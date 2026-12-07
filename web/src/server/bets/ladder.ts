/** The price markets that play money can bet on from the dashboard: the levels of the assets someone trades. */

import type { AccountFacts } from "@/core";
import type { PriceMarket } from "@/core/bets/cover";
import { strikeName, strikeOf } from "@/core/bets/names";
import type { Jupiter } from "./jupiter";
import { assetOf, atMost } from "./cover";

export interface LadderMarket {
  marketId: string;
  /** "Solana dips to $50 in 2026". */
  spoken: string;
  /** What a YES and a NO contract cost now, from 0 to 1. */
  buyYes: number;
  buyNo: number;
}

const CHEAPEST = 0.02;
const DEAREST = 0.95;
const MOST = 12;
const DEFAULT_ASSET = "Solana";

/** The price of each asset that the account can see, by the name the price markets use. */
function pricesOf(facts: AccountFacts): Map<string, number> {
  const quotes = [...(facts.markets ?? []).map(({ symbol, price }) => ({ symbol, price })), ...facts.positions.map(({ symbol, markPrice }) => ({ symbol, price: markPrice }))];
  return new Map(quotes.flatMap(({ symbol, price }) => (assetOf(symbol) ? [[assetOf(symbol)!, price] as const] : [])));
}

/** Open levels for each asset held, or for Solana when nothing is. The levels nearest to the price come first. */
export async function ladderFor(jupiter: Jupiter, facts: AccountFacts, waitMs: number): Promise<LadderMarket[]> {
  const held = [...new Set(facts.positions.flatMap(({ symbol }) => assetOf(symbol) ?? []))];
  const assets = held.length > 0 ? held : [DEFAULT_ASSET];
  const prices = pricesOf(facts);
  const lists = await Promise.all(assets.map(async (asset) => ({ asset, list: await atMost(jupiter.priceMarkets(asset), waitMs) })));
  const rows = lists.flatMap(({ asset, list }) => (list ?? []).flatMap((market: PriceMarket) => {
    const strike = strikeOf(market.event, market.title);
    if (!strike || !market.open || market.buyYes < CHEAPEST || market.buyYes > DEAREST) return [];
    const now = prices.get(asset);
    return [{ market, strike, gap: now ? Math.abs(strike.level - now) / now : strike.level }];
  }));
  rows.sort((a, b) => a.gap - b.gap || (a.market.closesAt ?? Infinity) - (b.market.closesAt ?? Infinity));
  return rows.slice(0, MOST).map(({ market, strike }) => ({ marketId: market.marketId, spoken: strikeName(strike), buyYes: market.buyYes, buyNo: market.buyNo }));
}
