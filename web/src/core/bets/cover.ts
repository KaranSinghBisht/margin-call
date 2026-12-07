/** Which price market covers a position best: one that pays when the price gets near the liquidation price. */

import type { PositionFacts } from "../types";
import { strikeName, strikeOf, type Strike } from "./names";
import type { Cover } from "./types";

/** One YES/NO market of a "What price will … hit" event, as the market lists it. */
export interface PriceMarket {
  marketId: string;
  /** The event's title: "What price will Solana hit in 2026?" */
  event: string;
  /** The market's title: "↓ 50". */
  title: string;
  open: boolean;
  /** What one YES contract costs, from 0 to 1. */
  buyYes: number;
  buyNo: number;
  /** What one contract of each side sells for. */
  sellYes: number;
  sellNo: number;
  closesAt: number | null;
}

/** Cheaper than this, it's too unlikely to be worth offering. Dearer than this, it's nearly certain already. */
const CHEAPEST = 0.01;
const DEAREST = 0.9;
/** Cover should last longer than the night. */
const LEAST_MS = 24 * 3600_000;

interface Candidate {
  market: PriceMarket;
  strike: Strike;
  before: boolean;
  gap: number;
}

function candidate(position: PositionFacts, market: PriceMarket, now: number): Candidate | null {
  const strike = strikeOf(market.event, market.title);
  const down = position.side === "long";
  if (!strike || !market.open || strike.down !== down || market.buyYes < CHEAPEST || market.buyYes > DEAREST) return null;
  if (market.closesAt !== null && market.closesAt - now < LEAST_MS) return null;
  // Only a level the price hasn't reached yet.
  if (down ? strike.level >= position.markPrice : strike.level <= position.markPrice) return null;
  const liquidation = position.liquidationPrice ?? position.markPrice;
  const before = position.liquidationPrice !== null && (down ? strike.level >= liquidation : strike.level <= liquidation);
  return { market, strike, before, gap: Math.abs(strike.level - liquidation) };
}

/** Prefers a level before liquidation, then the one nearest to it, then the market that closes first. Null if none fits. */
export function bestCover(position: PositionFacts, markets: PriceMarket[], now: number): Cover | null {
  const found = markets.flatMap((market) => candidate(position, market, now) ?? []);
  const closes = (one: Candidate) => one.market.closesAt ?? Number.MAX_SAFE_INTEGER;
  found.sort((a, b) => Number(b.before) - Number(a.before) || a.gap - b.gap || closes(a) - closes(b));
  const [best] = found;
  if (!best) return null;
  const { market, strike, before } = best;
  return { symbol: position.symbol, marketId: market.marketId, spoken: strikeName(strike), level: strike.level, price: market.buyYes, beforeLiquidation: before, closesAt: market.closesAt };
}
