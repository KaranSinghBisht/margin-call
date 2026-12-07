/** Account facts and call types from SPEC section 3. Pure data: no I/O anywhere in `core`. */

export interface PositionFacts {
  symbol: string;
  /** How to say the market's name out loud. */
  spoken: string;
  assetId: number;
  side: "long" | "short";
  /** Always positive, in units of the asset (56 = 56 SOL). */
  size: number;
  entryPrice: number;
  markPrice: number;
  notionalUsd: number;
  pnlUsd: number;
  /** How far the price has moved for (+) or against (−) the position since entry, in percent. */
  pnlPct: number | null;
  liquidationPrice: number | null;
  /** Percent the price must move to reach liquidation. 0 = already there. Null = no liquidation price. */
  distancePct: number | null;
  /** Funding since the position opened. Positive = received, negative = paid. */
  fundingUsd: number | null;
  hasStopLoss: boolean;
}

/** The size with a sign: negative for a short. */
export const signedSize = ({ side, size }: Pick<PositionFacts, "side" | "size">) => (side === "long" ? size : -size);

export interface AccountFacts {
  source: "live" | "replay";
  wallet: string;
  /** Milliseconds since 1970. */
  asOf: number;
  collateralUsd: number;
  equityUsd: number;
  pnlUsd: number;
  maintenanceUsd: number;
  /** Nearest to liquidation first. */
  positions: PositionFacts[];
}

export type Action =
  /** 5000 bps is half, 10000 closes it. `agreed` is the position the person agreed to cut; the guard refuses a larger or opposite one. */
  | { kind: "cut"; symbol: string; bps: number; agreed?: number }
  | { kind: "hold"; minutes: number };

export interface CallState {
  mode: "ring" | "ask";
  /** Symbol the conversation is about. */
  focus: string | null;
  /** A spoken trade that has been read back and is waiting for a clear yes. */
  pending: Action | null;
  turns: number;
  /** Silent turns in a row. Below zero while we wait for someone to come to the phone. */
  misses: number;
  /** The position that this call warns about, until it has been dealt with. Set in both modes. */
  warning?: string;
  /** A practice warning isn't real, so voicemail and call screeners mustn't hear it as one. */
  practice?: boolean;
  /** A machine is deciding whether to put us through. */
  screened?: boolean;
  /** The position that the keys of a ring act on, as it was when the call opened. */
  offered?: { symbol: string; agreed: number };
}

/**
 * What the guard lets us do for the focused position.
 * - `none`: no armed guard, so the voice can't trade.
 * - `danger`: cuts only inside the call line.
 * - `anytime`: the owner allowed cuts at any time.
 */
export type Scope = "none" | "danger" | "anytime";

/** What one position's guard allows. */
export interface PositionScope {
  scope: Scope;
  /** The guard's call line in percent, for `danger`. Defaults to 5. */
  callLinePct?: number;
  /** Where the guard cuts by itself, in percent. Missing when it won't: no guard, switched off, or on hold. */
  actLinePct?: number;
}

export interface TurnInput extends PositionScope {
  facts: AccountFacts;
  state: CallState;
  heard: string | null;
  digits: string | null;
  /** By symbol, when positions have different guards. `scope` and `callLinePct` cover the rest. */
  scopes?: Record<string, PositionScope>;
}

export interface TurnOutput {
  say: string;
  state: CallState;
  action: Action | null;
  /** True when only a model can answer. `say` is then the plain fallback. */
  needsModel: boolean;
  end: boolean;
}

/** What kept an action from ending in a plain "done". */
export type ActionProblem =
  | "failed" // rejected or never sent: nothing changed
  | "moved" // the guard refused because the position is no longer inside the call line
  | "stale" // the guard had already acted since the last prompt
  | "closed" // the position was already gone
  | "changed" // the position has grown or changed sides since the person agreed
  | "lagging" // it went through, but the new figures aren't in yet
  | "unsure"; // sent, and the result isn't known

export const DEFAULT_CALL_LINE_PCT = 5;
/** The guard's limit: 9000 slots at about 2.5 slots a second. */
export const MAX_HOLD_MINUTES = 60;
export const DEFAULT_HOLD_MINUTES = 60;
