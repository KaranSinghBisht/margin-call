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
/** How long the backstop waits after a pickup, and how long if there's a voice on the line. */
export const PICKED_UP_MS = 20_000;
export const TALKING_MS = 60_000;
/** How long the last warning still counts when deciding whether a new one is urgent. Daily limits last as long. */
const REMEMBER_MS = 24 * 3600_000;
/** Stands in for "no liquidation price", since JSON has no Infinity. */
const FAR_PCT = 1_000_000;

/** A position inside its call line. Positions in the same trader account (0 is cross margin) are liquidated together. */
export interface Danger {
  symbol: string;
  distancePct: number;
  account: number;
}

/** What the person last heard about one trader account. */
interface Told {
  /** How close it was then. Null means: take the next reading. */
  pct: number | null;
  /** Before this, it only rings again if it gets much closer. */
  until: number;
}

/** By trader account. One that isn't here hasn't been talked about, so it rings as soon as it's in danger. */
type Memory = Record<number, Told>;

/** A call the watcher didn't place: the person rang in, or asked to be rung. */
export interface OtherCall {
  callId: string;
  placedAt: number;
  /** The position it is about, if one was in danger. */
  symbol: string;
  account?: number;
  /** Nothing was in danger. Unless the person acts or holds, the call changes nothing for the watcher. */
  chat: boolean;
}

export type WatchState =
  | { phase: "quiet"; told: Memory }
  /** `rung` lists the accounts that the tries were for. Another one starts at its first try. */
  | { phase: "ringing"; callId: string; tries: number; rung: number[]; placedAt: number; symbol: string; account?: number; chat?: boolean; told: Memory }
  | { phase: "missed"; tries: number; rung: number[]; ringAgainAt: number; told: Memory };
type Ringing = Extract<WatchState, { phase: "ringing" }>;

/** What was decided about one trader account during a call. */
export interface Outcome {
  /** Null when the guard clearly refused it, so nothing changed. */
  cut?: "done" | "unsure" | null;
  /** How long the person asked it to hold. The quiet lasts at least that long, because the voice promised it. */
  holdMinutes?: number;
}

/** What the phone webhooks recorded about a call. */
export interface CallReport {
  answeredAt: number | null;
  /** There was a voice or a key press, from a person or a machine. */
  talking: boolean;
  /** A person certainly took part: a key, a clear yes, or words that no machine says. */
  engaged: boolean;
  /** By trader account, because one call can be about several. */
  outcomes: Record<number, Outcome>;
  /** Set once the call is over, however it ended. */
  endedAt: number | null;
}

export interface WatchInput {
  state: WatchState;
  now: number;
  /** The distance of each trader account's closest position, in danger or not. Accounts that can't be liquidated are missing. */
  distances: Record<number, number>;
  /** Every position inside its call line, closest first. */
  dangers: Danger[];
  /** The report for `state.callId` while ringing. */
  call: CallReport | null;
  /** A position the guard would let the backstop cut right now: inside the act line, not on hold, backstop on. */
  backstop: { symbol: string; account: number } | null;
}

export type WatchDecision =
  | { kind: "none" }
  /** `urgent`: they haven't heard about this account yet, or it's much closer than when they did. */
  | { kind: "ring"; symbol: string; tries: number; urgent: boolean }
  | { kind: "backstop"; symbol: string };

export interface WatchStep {
  state: WatchState;
  decision: WatchDecision;
}

export const IDLE: WatchState = { phase: "quiet", told: {} };

const stay = (state: WatchState): WatchStep => ({ state, decision: { kind: "none" } });
const muchCloser = (last: Told, { distancePct }: Danger) => last.pct !== null && distancePct <= last.pct * WORSE_BY;

function isDue(told: Memory, danger: Danger, now: number): boolean {
  const last = told[danger.account];
  return !last || now >= last.until || muchCloser(last, danger);
}

/** The phone company refused the call, so it doesn't count as a try. */
export const notPlaced = ({ tries, rung, told }: Ringing, now: number): WatchState => ({ phase: "missed", tries: tries - 1, rung, ringAgainAt: now + RETRY_AFTER_MS, told });

/** No calls are left today. Nobody heard this one, so the next urgent one is still measured from the last one they did hear. */
export function noCallsLeft({ account, told }: Ringing, now: number): WatchState {
  const last = account === undefined ? undefined : told[account];
  return { phase: "quiet", told: account === undefined || !last ? told : { ...told, [account]: { ...last, until: now + QUIET_MS } } };
}

/** Lets another call take over the line, so the watcher doesn't ring over the top of it. */
export function joinCall(state: WatchState, call: OtherCall): WatchState {
  const { tries, rung } = state.phase === "quiet" ? { tries: 1, rung: [] } : state;
  return { phase: "ringing", ...call, tries, rung: call.account === undefined ? rung : [...new Set([...rung, call.account])], told: state.told };
}

/** Advances one line by one pass. Safe to run as often as you like: it only acts when something is due. */
export function stepWatch(asked: WatchInput): WatchStep {
  const input = { ...asked, state: { ...asked.state, told: refreshed(asked) } };
  const { state, now, backstop } = input;
  if (backstop && !someoneDeciding(input, backstop.account)) {
    // Only this account is dealt with. A call that is under way and everything known about the others stay as they are.
    const told = { ...state.told, [backstop.account]: { pct: null, until: now + QUIET_MS } };
    return { state: { ...state, told }, decision: { kind: "backstop", symbol: backstop.symbol } };
  }
  const settled = settleCall(input);
  if (settled.phase === "ringing") return stay(settled);
  return settled.phase === "missed" ? afterMiss(settled, input) : whileQuiet(settled, input);
}

/** Fills in the readings that were left for later, and forgets what is more than a day old. */
function refreshed({ state, now, distances }: WatchInput): Memory {
  const recent = Object.entries(state.told).filter(([, { until }]) => now < until + REMEMBER_MS);
  return Object.fromEntries(recent.map(([account, last]) => [account, { ...last, pct: last.pct ?? distances[Number(account)] ?? FAR_PCT }]));
}

/** Moves a ringing line on once its call has ended or timed out. */
function settleCall(input: WatchInput): WatchState {
  const { state, now, call, dangers } = input;
  if (state.phase !== "ringing") return state;
  const limit = call?.answeredAt ? CALL_TIMEOUT_MS : RING_TIMEOUT_MS;
  if (!call?.endedAt && now - state.placedAt <= limit) return state;
  const { tries, rung, told } = state;
  const decided = decisions(call);
  if (state.chat && decided.length === 0) return { phase: "quiet", told };
  const reached = call !== null && (call.engaged || decided.length > 0);
  if (!reached && tries < MAX_TRIES) return { phase: "missed", tries, rung, ringAgainAt: now + RETRY_AFTER_MS, told };
  // If nobody picks up, the tries stood for everything that was due.
  const given = reached ? decided : dangers.filter((danger) => isDue(told, danger, now)).map(({ account }) => account);
  return { phase: "quiet", told: { ...told, ...hearAbout(state.account === undefined ? given : [state.account, ...given], input) } };
}

/** The accounts that were held or cut during the call, or may have been cut. */
const decisions = (call: CallReport | null) =>
  Object.entries(call?.outcomes ?? {}).flatMap(([account, { cut, holdMinutes }]) => (cut || holdMinutes ? [Number(account)] : []));

/** From now on, these accounts stay quiet for a while. A hold lasts as long as it was promised, also when another call follows. */
function hearAbout(accounts: number[], { state: { told }, now, call, distances }: WatchInput): Memory {
  const hear = (account: number): Told => {
    const pct = distances[account] ?? FAR_PCT;
    const { cut, holdMinutes = 0 } = call?.outcomes[account] ?? {};
    // When nobody knows whether a cut went through, look again now instead of going quiet.
    if (cut === "unsure") return { pct, until: now };
    return { pct, until: Math.max(now + QUIET_MS, told[account]?.until ?? 0, now + holdMinutes * 60_000) };
  };
  return Object.fromEntries(accounts.map((account) => [account, hear(account)]));
}

/**
 * The backstop gives a person on the line a moment to choose, if the call is about this account. Any voice counts here, because a
 * machine only delays it by 40 seconds.
 */
function someoneDeciding({ state, now, call }: WatchInput, account: number): boolean {
  if (state.phase !== "ringing" || state.account !== account || !call?.answeredAt || call.endedAt || decisions(call).length > 0) return false;
  return now - call.answeredAt < (call.talking ? TALKING_MS : PICKED_UP_MS);
}

/** Keeps the count of tries while the price hovers around the line, so it can't ring over and over. */
function afterMiss(state: Extract<WatchState, { phase: "missed" }>, { now, dangers }: WatchInput): WatchStep {
  const { told, ringAgainAt, tries, rung } = state;
  const due = dangers.find((danger) => isDue(told, danger, now));
  if (!due) return stay(now > ringAgainAt + QUIET_MS ? { phase: "quiet", told } : state);
  if (now < ringAgainAt) return stay(state);
  return rung.includes(due.account) ? ring(due, now, told, tries + 1, rung) : ring(due, now, told, 1, [...rung, due.account]);
}

function whileQuiet(state: Extract<WatchState, { phase: "quiet" }>, { now, dangers }: WatchInput): WatchStep {
  const due = dangers.find((danger) => isDue(state.told, danger, now));
  return due ? ring(due, now, state.told) : stay(state);
}

/** The server fills in the call id when it places the call. */
function ring(danger: Danger, now: number, told: Memory, tries = 1, rung = [danger.account]): WatchStep {
  const { symbol, account } = danger;
  const last = told[account];
  return {
    state: { phase: "ringing", callId: "", tries, rung, placedAt: now, symbol, account, told },
    decision: { kind: "ring", symbol, tries, urgent: !last || muchCloser(last, danger) },
  };
}
