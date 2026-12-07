/** Reads Phoenix's public API. No key needed. */

import { address, isAddress } from "@solana/kit";
import type { z } from "zod";
import type { MarketAccounts } from "@/core/guard";
import { KnownError } from "../log";
import { toAccount, type Account, type Market } from "./facts";
import { spokenName } from "./names";
import { exchangeKeys, marketList, traderState } from "./schema";

const REFERENCE_TTL_MS = 5 * 60_000;

export interface Phoenix {
  /** Null when the wallet has no Phoenix account. Throws when Phoenix can't be read. */
  readAccount(wallet: string, timeoutMs?: number): Promise<Account | null>;
  /** The on-chain accounts needed to trade a market. */
  marketAccounts(symbol: string): Promise<MarketAccounts>;
}

interface Reference {
  markets: Map<string, Market>;
  keys: z.output<typeof exchangeKeys>;
}

export function phoenixReader(baseUrl: string, now: () => number, send: typeof fetch = fetch): Phoenix {
  let cached: { at: number; value: Promise<Reference> } | null = null;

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
    const entries = markets.map(({ symbol, assetId, baseLotsDecimals, marketPubkey, splinePubkey, metadata }) => {
      const spoken = spokenName(symbol, metadata?.name, metadata?.assetClass);
      return [symbol, { symbol, spoken, assetId, baseLotsDecimals, orderbook: marketPubkey, splines: splinePubkey }] as const;
    });
    return { markets: new Map(entries), keys };
  }

  /** Markets and addresses rarely change. A failed load isn't kept. */
  function reference(timeoutMs: number): Promise<Reference> {
    if (cached && now() - cached.at < REFERENCE_TTL_MS) return cached.value;
    const value = loadReference(timeoutMs);
    const entry = { at: now(), value };
    cached = entry;
    value.catch(() => {
      if (cached === entry) cached = null;
    });
    return value;
  }

  return {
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
