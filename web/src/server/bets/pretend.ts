/** Jupiter's price markets as a play account sees them while it pretends that prices have moved. */

import type { AccountFacts, PlayAccount } from "@/core";
import type { PriceMarket } from "@/core/bets/cover";
import { pretendMarket, type PretendMarket } from "@/core/bets/pretend";
import type { Services } from "../services";
import { ASSET_NAMES, assetOf } from "./cover";
import type { Jupiter } from "./jupiter";
import type { JupMarket } from "./schema";

interface Prices {
  live: number;
  pretend: number;
}

const asMarket = ({ marketId, title, reached, closesAt, buyYes, buyNo, sellYes, sellNo }: PretendMarket): JupMarket => ({
  marketId, title, status: reached ? "closed" : "open", result: reached ? "yes" : null, closeTime: closesAt,
  pricing: { buyYesPriceUsd: buyYes, buyNoPriceUsd: buyNo, sellYesPriceUsd: sellYes, sellNoPriceUsd: sellNo },
});

/** The same reader at pretend prices. `pricesOf` is null for assets that we have no price for, and those stay as they are. */
function pretendJupiter(jupiter: Jupiter, pricesOf: (asset: string) => Prices | null): Jupiter {
  const moved = (asset: string, list: PriceMarket[]): PretendMarket[] => {
    const prices = pricesOf(asset);
    return list.map((one) => (prices ? pretendMarket(one, list.filter(({ event }) => event === one.event), prices.live, prices.pretend) : { ...one, reached: false }));
  };
  return {
    ...jupiter,
    priceMarkets: async (asset, timeoutMs) => moved(asset, await jupiter.priceMarkets(asset, timeoutMs)),
    async market(marketId, timeoutMs) {
      for (const asset of ASSET_NAMES) {
        const list = await jupiter.priceMarkets(asset, timeoutMs).catch(() => []);
        const found = list.find((one) => one.marketId === marketId && one.open) && moved(asset, list).find((one) => one.marketId === marketId);
        if (found) return asMarket(found);
      }
      // Decided for real, or not a price market.
      return jupiter.market(marketId, timeoutMs);
    },
    // Whatever is known is known at the real price.
    known: () => null,
  };
}

/** Our services for one play account. Without a pretend crash, they're the same. */
export function forPlay<S extends Pick<Services, "jupiter">>(services: S, { pretendPct }: Pick<PlayAccount, "pretendPct">, { markets = [] }: Pick<AccountFacts, "markets">): S {
  if (pretendPct === 0) return services;
  const prices = new Map(markets.map(({ symbol, price }) => [assetOf(symbol), { live: price / (1 + pretendPct / 100), pretend: price }]));
  return { ...services, jupiter: pretendJupiter(services.jupiter, (asset) => prices.get(asset) ?? null) };
}
