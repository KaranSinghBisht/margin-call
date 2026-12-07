/** Phoenix's cross-margin rules, as far as a play-money account needs them. */

import type { AccountFacts, PositionFacts, Quote, Side } from "../types";

export const signOf = (side: Side) => (side === "long" ? 1 : -1);

/** Rounds down to a size that can be traded. The tiny addition keeps 0.3 from becoming 0.2999. */
export const toLots = (size: number, decimals: number) => Math.floor(size * 10 ** decimals + 1e-6) / 10 ** decimals;

/**
 * The price at which the account's equity falls to its maintenance margin, if only this market moves. `equity` is the account's
 * worth at `mark`, and `otherMaintenance` what its other positions need. Null when no price does that.
 */
export function liquidationPrice(size: number, mark: number, equity: number, otherMaintenance: number, maintenance: number): number | null {
  const price = (otherMaintenance - equity + size * mark) / (size - Math.abs(size) * maintenance);
  return Number.isFinite(price) && price > 0 ? price : null;
}

/** How far the price is from there, in percent. 0 = already past it. */
export function distancePct(size: number, mark: number, liquidation: number | null): number | null {
  return liquidation === null ? null : Math.max(0, (((mark - liquidation) * Math.sign(size)) / mark) * 100);
}

const quoteFor = (facts: AccountFacts, symbol: string) => facts.markets?.find((market) => market.symbol === symbol);

/** The largest size that the account can still open or add. */
export function mostToAdd(facts: AccountFacts, quote: Quote): number {
  const used = facts.positions.reduce((sum, { symbol, notionalUsd }) => sum + notionalUsd / (quoteFor(facts, symbol)?.maxLeverage ?? 1), 0);
  const value = (facts.equityUsd - used) / (1 / quote.maxLeverage + quote.fee);
  return Math.max(0, toLots(value / quote.price, quote.decimals));
}

export interface Outlook {
  size: number;
  liquidationPrice: number | null;
  distancePct: number | null;
}

/** The position after a trade, before it happens. */
export function outlook(facts: AccountFacts, quote: Quote, side: Side, size: number): Outlook {
  const held: PositionFacts | undefined = facts.positions.find(({ symbol }) => symbol === quote.symbol);
  const others = facts.positions.filter((position) => position !== held);
  const otherMaintenance = others.reduce((sum, { symbol, notionalUsd }) => sum + notionalUsd * (quoteFor(facts, symbol)?.maintenance ?? 0), 0);
  const total = signOf(side) * ((held?.size ?? 0) + size);
  const equity = facts.equityUsd - size * quote.price * quote.fee;
  const liquidation = liquidationPrice(total, quote.price, equity, otherMaintenance, quote.maintenance);
  return { size: Math.abs(total), liquidationPrice: liquidation, distancePct: distancePct(total, quote.price, liquidation) };
}
