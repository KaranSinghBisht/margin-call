/** Prediction-market bets: YES or NO contracts that pay $1 each if they win. Pure data. */

export interface BetFacts {
  /** The position's address on Solana, or the play bet's id. */
  id: string;
  marketId: string;
  /** What it's on, the way it's said: "Solana dips to $50 in 2026". */
  spoken: string;
  side: "yes" | "no";
  contracts: number;
  /** What one contract cost on average, from 0 to 1. */
  avgPrice: number;
  /** What one contract sells for now, from 0 to 1. Null once the market has closed. */
  price: number | null;
  costUsd: number;
  /** Null once the market has closed. */
  valueUsd: number | null;
  pnlUsd: number | null;
  /** Contracts × $1: what it pays if it wins. */
  payoutUsd: number;
  status: "open" | "won" | "lost";
  /** Something is happening now, like a game in progress. */
  live: boolean;
  /** Milliseconds since 1970, or null when unknown. */
  closesAt: number | null;
  /** Where it was placed, if that isn't Jupiter. */
  venue?: "World";
  /** When it was won, where that's known. */
  decidedAt?: number;
  /** Its market couldn't be read just now, so there's no price. */
  unpriced?: boolean;
}

/** A bet that pays when a price gets to a level: cover for a position that's close to liquidation. */
export interface Cover {
  /** The position it covers. */
  symbol: string;
  marketId: string;
  /** "Solana dips to $50 in 2026". */
  spoken: string;
  /** The level, in dollars. */
  level: number;
  /** What one YES contract costs now, from 0 to 1. */
  price: number;
  /** Priced for a pretend crash. */
  pretend?: true;
  /** The level comes before the liquidation price, so it pays out before the position would be liquidated. */
  beforeLiquidation: boolean;
  closesAt: number | null;
}

/** Cover is worth looking for this close to liquidation, in percent. */
export const COVER_WITHIN_PCT = 20;

/** Cover is bought for this much play money. */
export const COVER_USD = 10;

/** What a bet of `usd` pays if it wins, in whole contracts' worth of dollars. */
export const payoutOf = (usd: number, price: number) => (price > 0 ? Math.floor((usd / price) * 100) / 100 : 0);
