/** Price levels from Jupiter's "What price will … hit" markets: bets for play money, and the odds a call can quote. */

import type { AccountFacts } from "@/core";
import type { OddsQuote } from "@/core/bets/odds";
import { strikeName, strikeOf } from "@/core/bets/names";
import type { Jupiter } from "./jupiter";
import { assetOf, atMost } from "./cover";

/** The dashboard's bets form shows the same thing. */
export type LadderMarket = OddsQuote;

const CHEAPEST = 0.02;
const DEAREST = 0.95;
const MOST = 30;
/** Asked about even when nobody holds them. */
const ALWAYS = ["SOL", "BTC"];

/** The price of each market that the account can see. */
function pricesOf(facts: AccountFacts): Map<string, number> {
  const quotes = [...(facts.markets ?? []).map(({ symbol, price }) => [symbol, price] as const), ...facts.positions.map(({ symbol, markPrice }) => [symbol, markPrice] as const)];
  return new Map(quotes);
}

/** Open levels for each market held, and for SOL and BTC. The levels nearest to the price come first. */
export async function ladderFor(jupiter: Jupiter, facts: AccountFacts, waitMs: number): Promise<LadderMarket[]> {
  const symbols = [...new Set([...facts.positions.map(({ symbol }) => symbol), ...ALWAYS])].filter((symbol) => assetOf(symbol) !== null);
  const prices = pricesOf(facts);
  const lists = await Promise.all(symbols.map(async (symbol) => ({ symbol, list: await atMost(jupiter.priceMarkets(assetOf(symbol)!), waitMs) })));
  const rows = lists.flatMap(({ symbol, list }) =>
    (list ?? []).flatMap((market) => {
      const strike = strikeOf(market.event, market.title);
      if (!strike || !market.open || market.buyYes < CHEAPEST || market.buyYes > DEAREST) return [];
      const now = prices.get(symbol);
      const quote: OddsQuote = { marketId: market.marketId, spoken: strikeName(strike), symbol, down: strike.down, level: strike.level, buyYes: market.buyYes, buyNo: market.buyNo, closesAt: market.closesAt };
      return [{ quote, gap: now ? Math.abs(strike.level - now) / now : Infinity }];
    }),
  );
  rows.sort((a, b) => a.gap - b.gap || (a.quote.closesAt ?? Infinity) - (b.quote.closesAt ?? Infinity));
  return rows.slice(0, MOST).map(({ quote }) => quote);
}
