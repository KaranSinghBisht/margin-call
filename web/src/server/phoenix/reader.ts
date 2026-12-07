/** Reads Phoenix's public API. No key needed. */

import { address, isAddress } from "@solana/kit";
import type { z } from "zod";
import type { Quote } from "@/core";
import type { MarketAccounts } from "@/core/guard";
import { KnownError } from "../log";
import { toAccount, type Account, type Market } from "./facts";
import { spokenName } from "./names";
import { exchangeKeys, latestStats, marketList, traderState } from "./schema";

const REFERENCE_TTL_MS = 5 * 60_000;
/** Everyone's play accounts share one reading of the prices. */
const PRICES_TTL_MS = 1_500;

export interface Phoenix {
  /** Null when the wallet has no Phoenix account. Throws when Phoenix can't be read. */
  readAccount(wallet: string, timeoutMs?: number): Promise<Account | null>;
  /** Live prices of the markets that can be traded in cross margin, with Phoenix's rules for each. */
  quotes(timeoutMs?: number): Promise<Quote[]>;
  /** The on-chain accounts needed to trade a market. */
  marketAccounts(symbol: string): Promise<MarketAccounts>;
}

interface Reference {
  markets: Map<string, Market>;
  keys: z.output<typeof exchangeKeys>;
}

/** Phoenix liquidates at a share of the margin that the highest leverage needs: for SOL, half of 1/25, so 2% of the position. */
function rulesOf({ marketStatus, isolatedOnly, takerFee, leverageTiers, riskFactors }: z.output<typeof marketList>[number]): Market["rules"] {
  const maxLeverage = leverageTiers?.[0]?.maxLeverage;
  if (marketStatus !== "active" || isolatedOnly || !maxLeverage || !riskFactors) return null;
  return { maxLeverage, maintenance: riskFactors.maintenanceBps / 10_000 / maxLeverage, fee: takerFee ?? 0 };
}

/** Keeps the last result for a while. A failed load isn't kept. */
function remember<T>(ttlMs: number, now: () => number, load: (timeoutMs: number) => Promise<T>): (timeoutMs: number) => Promise<T> {
  let cached: { at: number; value: Promise<T> } | null = null;
  return (timeoutMs) => {
    if (cached && now() - cached.at < ttlMs) return cached.value;
    const entry = { at: now(), value: load(timeoutMs) };
    cached = entry;
    entry.value.catch(() => {
      if (cached === entry) cached = null;
    });
    return entry.value;
  };
}

export function phoenixReader(baseUrl: string, now: () => number, send: typeof fetch = fetch): Phoenix {

  async function read<T extends z.ZodType>(path: string, schema: T, timeoutMs: number): Promise<z.output<T>> {
    const response = await send(`${baseUrl}${path}`, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    if (!response.ok) throw new KnownError(`Phoenix answered ${response.status}`);
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) throw new KnownError("Phoenix sent a response in an unknown shape");
    return parsed.data;
  }

  async function loadReference(timeoutMs: number): Promise<Reference> {
    const [markets, keys] = await Promise.all([
      read("/v1/view/exchange/markets", marketList, timeoutMs),
      read("/v1/view/exchange/keys", exchangeKeys, timeoutMs),
    ]);
    const entries = markets.map((row) => {
      const { symbol, assetId, baseLotsDecimals, marketPubkey, splinePubkey, metadata } = row;
      const spoken = spokenName(symbol, metadata?.name, metadata?.assetClass);
      return [symbol, { symbol, spoken, assetId, baseLotsDecimals, orderbook: marketPubkey, splines: splinePubkey, rules: rulesOf(row) }] as const;
    });
    return { markets: new Map(entries), keys };
  }

  async function loadQuotes(timeoutMs: number): Promise<Quote[]> {
    const [{ markets }, { markets: prices }] = await Promise.all([reference(timeoutMs), read("/v1/markets/stats/latest", latestStats, timeoutMs)]);
    return prices.flatMap(({ symbol, mark_price: price }) => {
      const market = markets.get(symbol);
      if (!market?.rules || !(price > 0)) return [];
      return [{ symbol, spoken: market.spoken, assetId: market.assetId, price, decimals: market.baseLotsDecimals, ...market.rules }];
    });
  }

  // Markets and addresses rarely change.
  const reference = remember(REFERENCE_TTL_MS, now, loadReference);
  const quotes = remember(PRICES_TTL_MS, now, loadQuotes);

  return {
    quotes: (timeoutMs = 4_000) => quotes(timeoutMs),
    async readAccount(wallet, timeoutMs = 4_000) {
      if (!isAddress(wallet)) throw new KnownError("not a wallet address");
      const [state, { markets }] = await Promise.all([read(`/v1/trader/state/${wallet}`, traderState, timeoutMs), reference(timeoutMs)]);
      return toAccount(state, markets, now());
    },
    async marketAccounts(symbol) {
      const { markets, keys } = await reference(4_000);
      const market = markets.get(symbol);
      if (!market) throw new KnownError("unknown market");
      return {
        assetId: market.assetId,
        orderbook: address(market.orderbook),
        splines: address(market.splines),
        perpAssetMap: address(keys.perpAssetMap),
        globalTraderIndex: keys.globalTraderIndex.map((key) => address(key)),
        activeTraderBuffer: keys.activeTraderBuffer.map((key) => address(key)),
      };
    },
  };
}
