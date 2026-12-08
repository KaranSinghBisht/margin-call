/** Account facts and call types from SPEC section 3. Pure data: no I/O anywhere in `core`. */

import type { OddsQuote } from "./bets/odds";
import type { SoonQuote } from "./bets/soon";
import type { BetFacts, Cover } from "./bets/types";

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

/** A market that can be bought on this account, at Phoenix's price and by its rules. */
export interface Quote {
  symbol: string;
  spoken: string;
  assetId: number;
  price: number;
  maxLeverage: number;
  /** The share of a position's value that must be left, or it's liquidated. */
  maintenance: number;
  /** A share of the trade's value. */
  fee: number;
  /** Sizes come in steps of 10 to the power of minus this. */
  decimals: number;
}

export interface AccountFacts {
  /** `play` is play money at live prices, `replay` the recorded night. */
  source: "live" | "replay" | "play";
  wallet: string;
  /** Milliseconds since 1970. */
  asOf: number;
  collateralUsd: number;
  equityUsd: number;
  pnlUsd: number;
  maintenanceUsd: number;
  /** Nearest to liquidation first. */
  positions: PositionFacts[];
  /** What can be bought or shorted by voice. Missing where the voice can only make positions smaller. */
  markets?: Quote[];
  /** Prediction-market bets, open ones first. Missing where they couldn't be read. */
  bets?: BetFacts[];
  /** A bet that would cover each position in danger, where one was found. */
  cover?: Cover[];
  /** Prices of "What price will … hit" markets, for questions about the odds. */
  odds?: OddsQuote[];
  /** A play account's prices are all moved by this much. Missing at real prices. */
  pretendPct?: number;
  /** What World's traders think of the next minutes. Missing where World isn't available. */
  soon?: SoonQuote[];
}

export type Side = PositionFacts["side"];

/** What to ring about, apart from danger. */
export type AlertRule =
  | { kind: "price"; symbol: string; spoken: string; above: boolean; at: number }
  /** The account is worth `at` dollars. `said` is how to put it: "Your account has doubled." */
  | { kind: "equity"; above: boolean; at: number; said: string }
  /** Something worth a call that nobody had to ask for, such as a bet that won. `said` opens the call. Never set by a person. */
  | { kind: "news"; said: string }
  /** A call they asked for, every day or every few hours: where everything stands. `greeting` fits their time of day, `since` is what the account was worth last time. */
  | { kind: "briefing"; greeting: string; since?: { usd: number; hours: number } };

/** Calls that are ours to place. Nobody sets these up from a call or a form. */
export type Unasked = Extract<AlertRule, { kind: "news" | "briefing" }>;

export type Action =
  /** 5000 bps is half, 10000 closes it. `agreed` is the position the person agreed to cut; the guard refuses a larger or opposite one. */
  | { kind: "cut"; symbol: string; bps: number; agreed?: number }
  /** Opens a position or adds to one. `price` is the one that was read out. Only where `AccountFacts.markets` has it. */
  | { kind: "add"; symbol: string; side: Side; size: number; price: number }
  | { kind: "alert"; rule: AlertRule }
  /** A call every so many hours with an update, or null to stop them. */
  | { kind: "updates"; everyHours: number | null }
  | { kind: "hold"; minutes: number }
  /** Buys a bet that pays if the price gets to `cover.level`. Play money only. */
  | { kind: "cover"; cover: Cover; usd: number };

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
  /** How often we've asked for the key that confirms a trade with real money. */
  asks?: number;
  /** Positions in danger that this call has mentioned, or that were in danger when it started. */
  known?: string[];
  /** The alert that this call is about. */
  because?: AlertRule;
  /** They want to buy or short, and we asked how much. */
  wants?: { symbol: string; side: Side; leverage: number | null };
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
  /** What we said last, where it's known. Helps a model with "what does that mean?". */
  previous?: string;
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
/**
 * The guard holds for 9,000 slots at most, and in December 2026 Solana makes one about every 213 ms. That is 32 minutes, so half an
 * hour is the most the voice offers. The server measures the slot time for every hold, and if slots ever come faster than every
 * 200 ms, the voice promises the shorter time that 9,000 of them last.
 */
export const MAX_HOLD_MINUTES = 30;
export const DEFAULT_HOLD_MINUTES = 30;
