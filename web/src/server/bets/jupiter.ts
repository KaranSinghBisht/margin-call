/**
 * Reads Jupiter's prediction API: anyone's bets, and the markets they're on. Without a key it allows one request every two seconds,
 * so requests wait their turn and answers are kept for a while. Nothing here places a bet.
 */

import type { z } from "zod";
import type { PriceMarket } from "@/core/bets/cover";
import { KnownError } from "../log";
import { eventList, eventWithMarkets, market, positionList, type JupMarket, type JupPosition } from "./schema";

export interface Jupiter {
  /** The open and recently decided bets of a wallet. */
  positions(wallet: string, timeoutMs?: number): Promise<JupPosition[]>;
  market(marketId: string, timeoutMs?: number): Promise<JupMarket>;
  /** Every open "What price will … hit" market for an asset, such as "Solana". */
  priceMarkets(asset: string, timeoutMs?: number): Promise<PriceMarket[]>;
  /** A price market from a list loaded in the last two minutes, without asking Jupiter. */
  known(marketId: string): PriceMarket | null;
}

export interface JupiterConfig {
  baseUrl: string;
  apiKey: string | null;
}

const GAP_WITHOUT_KEY_MS = 2_100;
const GAP_WITH_KEY_MS = 120;
const POSITIONS_TTL_MS = 20_000;
const MARKET_TTL_MS = 20_000;
const PRICE_MARKETS_TTL_MS = 120_000;
/** The events that close soonest are the cheapest cover. Two are enough with the year-long one. */
const MOST_EVENTS = 3;

/** Lets requests out one at a time, `gapMs` apart. Gives up early when the wait alone would take too long. */
function queue(gapMs: number, now: () => number) {
  let free = 0;
  return async <T>(timeoutMs: number, run: () => Promise<T>): Promise<T> => {
    const start = Math.max(now(), free);
    if (start - now() > timeoutMs) throw new KnownError("Jupiter is busy");
    free = start + gapMs;
    if (start > now()) await new Promise((resolve) => setTimeout(resolve, start - now()));
    return run();
  };
}

/** Answers by key, kept for `ttlMs`. A failed load isn't kept. */
function cache<T>(ttlMs: number, now: () => number) {
  const kept = new Map<string, { at: number; value: Promise<T> }>();
  const get = (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = kept.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const entry = { at: now(), value: load() };
    kept.set(key, entry);
    entry.value.catch(() => kept.get(key) === entry && kept.delete(key));
    return entry.value;
  };
  /** Keeps an answer that came along with another one. */
  const prime = (key: string, value: T) => void kept.set(key, { at: now(), value: Promise.resolve(value) });
  return { get, prime };
}

const isPriceEvent = (title: string, asset: string) => title.toLowerCase().startsWith(`what price will ${asset.toLowerCase()} hit`);

export function jupiterReader({ baseUrl, apiKey }: JupiterConfig, now: () => number = Date.now, send: typeof fetch = fetch): Jupiter {
  const turn = queue(apiKey ? GAP_WITH_KEY_MS : GAP_WITHOUT_KEY_MS, now);
  const headers: Record<string, string> = apiKey ? { "x-api-key": apiKey } : {};

  async function read<T extends z.ZodType>(path: string, schema: T, timeoutMs: number): Promise<z.output<T>> {
    return turn(timeoutMs, async () => {
      const response = await send(`${baseUrl}${path}`, { headers, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
      if (!response.ok) throw new KnownError(`Jupiter answered ${response.status}`);
      const parsed = schema.safeParse(await response.json());
      if (!parsed.success) throw new KnownError("Jupiter sent a response in an unknown shape");
      return parsed.data;
    });
  }

  const positions = cache<JupPosition[]>(POSITIONS_TTL_MS, now);
  const markets = cache<JupMarket>(MARKET_TTL_MS, now);
  const priceLists = cache<PriceMarket[]>(PRICE_MARKETS_TTL_MS, now);
  const seen = new Map<string, { at: number; market: PriceMarket }>();

  async function loadPriceMarkets(asset: string, timeoutMs: number): Promise<PriceMarket[]> {
    const query = encodeURIComponent(`What price will ${asset} hit`);
    const { data } = await read(`/events/search?query=${query}&limit=10`, eventList, timeoutMs);
    const events = data
      .filter((event) => event.isActive !== false && isPriceEvent(event.metadata?.title ?? "", asset))
      .sort((a, b) => Date.parse(a.metadata?.closeTime ?? "") - Date.parse(b.metadata?.closeTime ?? ""))
      .slice(0, MOST_EVENTS);
    const full = await Promise.all(events.map((event) => read(`/events/${encodeURIComponent(event.eventId)}?includeMarkets=true`, eventWithMarkets, timeoutMs)));
    return full.flatMap((event) =>
      event.markets.map((one) => {
        markets.prime(one.marketId, one);
        const { buyYesPriceUsd = 0, buyNoPriceUsd = 0, sellYesPriceUsd = 0, sellNoPriceUsd = 0 } = one.pricing ?? {};
        const title = event.metadata?.title ?? "";
        const found = { marketId: one.marketId, event: title, title: one.title, open: one.status === "open", buyYes: buyYesPriceUsd, buyNo: buyNoPriceUsd, sellYes: sellYesPriceUsd, sellNo: sellNoPriceUsd, closesAt: one.closeTime };
        seen.set(one.marketId, { at: now(), market: found });
        return found;
      }),
    );
  }

  return {
    positions: (wallet, timeoutMs = 4_000) =>
      positions.get(wallet, async () => (await read(`/positions?ownerPubkey=${encodeURIComponent(wallet)}&start=0&end=50`, positionList, timeoutMs)).data),
    market: (marketId, timeoutMs = 4_000) => markets.get(marketId, () => read(`/markets/${encodeURIComponent(marketId)}`, market, timeoutMs)),
    known: (marketId) => {
      const hit = seen.get(marketId);
      return hit && now() - hit.at < PRICE_MARKETS_TTL_MS ? hit.market : null;
    },
    priceMarkets: (asset, timeoutMs = 12_000) => priceLists.get(asset, () => loadPriceMarkets(asset, timeoutMs)),
  };
}
