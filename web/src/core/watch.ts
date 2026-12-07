/**
 * When to ring, when to ring again and when to let the backstop act, for one line. Pure: the server passes in the
 * time, the account and what happened to the last call, then carries out the decision.
 *
 * quiet → ringing → finished (quiet for 30 minutes) or missed → ring again after 60 seconds, three tries.
 */

export const MAX_TRIES = 3;
export const RETRY_AFTER_MS = 60_000;
export const QUIET_MS = 30 * 60_000;
/** Within the quiet period, ring again once the distance has fallen by another third. */
export const WORSE_BY = 2 / 3;
/** A phone rings for about a minute. Past this with no answer, the call counts as missed. */
export const RING_TIMEOUT_MS = 90_000;
/** Twilio trial calls end after 10 minutes. */
export const CALL_TIMEOUT_MS = 11 * 60_000;
/** How long the backstop waits for someone who has just picked up, and for someone who is talking. */
export const PICKED_UP_MS = 20_000;
export const TALKING_MS = 60_000;
/** Stands in for "no liquidation price", since JSON has no Infinity. */
const FAR_PCT = 1_000_000;

/** `baselinePct` is how close it was when the quiet began. Null means: take the next reading. */
type Quiet = { phase: "quiet"; until: number; baselinePct: number | null };

/** A call the watcher didn't place: the person rang in, or asked to be rung. */
export interface OtherCall {
  callId: string;
  placedAt: number;
  /** The position it is about, if one was in danger. */
  symbol: string;
  /** Nothing was in danger. Unless the person acts or holds, the call changes nothing for the watcher. */
  chat: boolean;
}

export type WatchState =
  | Quiet
  /** `before` is the quiet period that another call interrupted. */
  | { phase: "ringing"; callId: string; tries: number; placedAt: number; symbol: string; chat?: boolean; before?: Quiet }
  | { phase: "missed"; tries: number; ringAgainAt: number };

/** What the phone webhooks recorded about a call. */
export interface CallReport {
  answeredAt: number | null;
  /** The person pressed a key or said something that made sense. Voicemail never does. */
  engaged: boolean;
  outcome: "acted" | "held" | "unsure" | null;
  /** How long the person asked it to hold. The quiet lasts at least that long, because the voice promised it. */
  holdMinutes?: number;
  /** Set once the call is over, however it ended. */
  endedAt: number | null;
}

export interface WatchInput {
  state: WatchState;
  now: number;
  /** Distance of the position closest to liquidation, in danger or not. Null when nothing can be liquidated. */
  nearestPct: number | null;
  /** The closest position inside its call line, if any. */
  danger: { symbol: string; distancePct: number } | null;
  /** The report for `state.callId` while ringing. */
  call: CallReport | null;
  /** A position the guard would let the backstop cut right now: inside the act line, not on hold, backstop on. */
  backstop: { symbol: string } | null;
}

export type WatchDecision =
  | { kind: "none" }
  | { kind: "ring"; symbol: string; tries: number }
  | { kind: "backstop"; symbol: string };

export interface WatchStep {
  state: WatchState;
  decision: WatchDecision;
}

export const IDLE: WatchState = { phase: "quiet", until: 0, baselinePct: null };

const stay = (state: WatchState): WatchStep => ({ state, decision: { kind: "none" } });
const quiet = (now: number, baselinePct: number | null, ms = QUIET_MS): WatchState => ({ phase: "quiet", until: now + ms, baselinePct });

/** Lets another call take over the line, so the watcher doesn't ring over the top of it. */
export function joinCall(state: WatchState, call: OtherCall): WatchState {
  const before = state.phase === "quiet" ? state : state.phase === "ringing" ? state.before : undefined;
  return { phase: "ringing", ...call, tries: state.phase === "quiet" ? 1 : state.tries, before };
}

/** Advances one line by one pass. Safe to run as often as you like: it only acts when something is due. */
export function stepWatch(input: WatchInput): WatchStep {
  if (input.backstop && !someoneDeciding(input)) {
    return { state: quiet(input.now, null), decision: { kind: "backstop", symbol: input.backstop.symbol } };
  }
  const state = settleCall(input);
  if (state.phase === "ringing") return stay(state);
  return state.phase === "missed" ? afterMiss(state, input) : whileQuiet(state, input);
}

/** Moves a ringing line on once its call has ended or timed out. */
function settleCall({ state, now, call, nearestPct }: WatchInput): WatchState {
  if (state.phase !== "ringing") return state;
  const limit = call?.answeredAt ? CALL_TIMEOUT_MS : RING_TIMEOUT_MS;
  if (!call?.endedAt && now - state.placedAt <= limit) return state;
  // When nobody knows whether a cut went through, look again now instead of going quiet.
  if (call?.outcome === "unsure") return IDLE;
  if (state.chat && !call?.outcome) return state.before ?? IDLE;
  const spokeTo = call?.endedAt ? call.engaged : call?.answeredAt;
  if (!spokeTo) return missed(state.tries, now, nearestPct);
  return quiet(now, nearestPct ?? FAR_PCT, Math.max(QUIET_MS, (call?.holdMinutes ?? 0) * 60_000, (state.before?.until ?? 0) - now));
}

function missed(tries: number, now: number, nearestPct: number | null): WatchState {
  if (tries >= MAX_TRIES) return quiet(now, nearestPct ?? FAR_PCT);
  return { phase: "missed", tries, ringAgainAt: now + RETRY_AFTER_MS };
}

/** The backstop gives a person on the line a moment to choose for themselves. */
function someoneDeciding({ state, now, call }: WatchInput): boolean {
  if (state.phase !== "ringing" || !call?.answeredAt || call.endedAt || call.outcome) return false;
  return now - call.answeredAt < (call.engaged ? TALKING_MS : PICKED_UP_MS);
}

/** Keeps the count of tries while the price hovers around the line, so it can't ring over and over. */
function afterMiss(state: Extract<WatchState, { phase: "missed" }>, { now, danger }: WatchInput): WatchStep {
  if (!danger) return stay(now > state.ringAgainAt + QUIET_MS ? IDLE : state);
  return now < state.ringAgainAt ? stay(state) : ring(danger.symbol, state.tries + 1, now);
}

function whileQuiet(state: Extract<WatchState, { phase: "quiet" }>, { now, danger, nearestPct }: WatchInput): WatchStep {
  if (now >= state.until) return danger ? ring(danger.symbol, 1, now) : stay(IDLE);
  if (state.baselinePct === null) return stay({ ...state, baselinePct: nearestPct ?? FAR_PCT });
  const worse = danger !== null && danger.distancePct <= state.baselinePct * WORSE_BY;
  return worse ? ring(danger.symbol, 1, now) : stay(state);
}

/** The server fills in the call id when it places the call. */
function ring(symbol: string, tries: number, now: number): WatchStep {
  return { state: { phase: "ringing", callId: "", tries, placedAt: now, symbol }, decision: { kind: "ring", symbol, tries } };
}
