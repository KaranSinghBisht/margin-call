/** Cover for positions that are getting close to liquidation, from the price markets that Jupiter lists. */

import type { AccountFacts } from "@/core";
import { bestCover, type PriceMarket } from "@/core/bets/cover";
import type { Cover } from "@/core/bets/types";
import type { Jupiter } from "./jupiter";

/** How the price markets name each asset. */
const ASSETS: Record<string, string> = { SOL: "Solana", BTC: "Bitcoin", ETH: "Ethereum", XRP: "XRP" };
/** Cover is worth looking for this close to liquidation, in percent. */
export const COVER_WITHIN_PCT = 20;

export const assetOf = (symbol: string): string | null => ASSETS[symbol] ?? null;
export const ASSET_NAMES = Object.values(ASSETS);

/** Null after `ms`. The work goes on, so that its answer is kept for next time. */
export function atMost<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([work.catch(() => null), late]).finally(() => clearTimeout(timer));
}

const wanted = (facts: AccountFacts) =>
  facts.positions.filter(({ symbol, distancePct }) => assetOf(symbol) !== null && distancePct !== null && distancePct <= COVER_WITHIN_PCT);

/** Starts loading what positions in danger would need, without waiting for it. */
export function warmCover(jupiter: Jupiter, facts: AccountFacts): void {
  for (const { symbol } of wanted(facts)) jupiter.priceMarkets(assetOf(symbol)!).catch(() => undefined);
}

/** The best cover for each position near liquidation, from what can be read within `waitMs`. */
export async function coverFor(jupiter: Jupiter, facts: AccountFacts, now: number, waitMs: number): Promise<Cover[]> {
  const found = await Promise.all(
    wanted(facts).map(async (position) => {
      const markets = await atMost(jupiter.priceMarkets(assetOf(position.symbol)!), waitMs);
      return markets ? bestCover(position, markets, now) : null;
    }),
  );
  return found.flatMap((cover) => cover ?? []);
}

/** A price market by its id, among those already loaded or loading for the assets we know. */
export async function findPriceMarket(jupiter: Jupiter, marketId: string, waitMs: number): Promise<PriceMarket | null> {
  const known = jupiter.known(marketId);
  if (known) return known;
  const lists = await Promise.all(ASSET_NAMES.map((asset) => atMost(jupiter.priceMarkets(asset), waitMs)));
  return lists.flatMap((list) => list ?? []).find((market) => market.marketId === marketId) ?? null;
}
