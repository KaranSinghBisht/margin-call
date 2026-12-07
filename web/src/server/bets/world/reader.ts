/** Reads World, a prediction market on Solana: anyone's bets, and what its traders think of the next hour. Nothing here places a bet. */

import type { z } from "zod";
import type { SoonQuote } from "@/core/bets/soon";
import type { BetFacts } from "@/core/bets/types";
import { KnownError } from "../../log";
import { cache } from "../cache";
import { openBet, soonQuotes, wonBet } from "./facts";
import { activityList, event, eventList, positionList } from "./schema";

export interface World {
  /** The open bets of a wallet, and what it won in the last day. */
  bets(wallet: string, timeoutMs?: number): Promise<BetFacts[]>;
  /** The chance that a price is higher when the current 5, 15 or 60 minutes are over. */
  soon(timeoutMs?: number): Promise<SoonQuote[]>;
}

export interface WorldConfig {
  baseUrl: string;
  apiKey: string;
}

const BETS_TTL_MS = 20_000;
const SOON_TTL_MS = 10_000;
/** An answer takes up to a second, and a call can't wait that long. */
const STALE_MS = 45_000;
/** In a market that lasts five minutes, half a minute is a long time. */
const SOON_STALE_MS = 10_000;
const TITLE_TTL_MS = 6 * 3600_000;
const WINS_FOR_MS = 24 * 3600_000;
const MOST_BETS = 50;

export function worldReader({ baseUrl, apiKey }: WorldConfig, now: () => number = Date.now, send: typeof fetch = fetch): World {
  async function read<T extends z.ZodType>(path: string, schema: T, timeoutMs: number): Promise<z.output<T>> {
    const response = await send(`${baseUrl}${path}`, { headers: { "x-api-key": apiKey }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    if (!response.ok) throw new KnownError(`World answered ${response.status}`);
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) throw new KnownError("World sent a response in an unknown shape");
    return parsed.data;
  }

  const bets = cache<BetFacts[]>(BETS_TTL_MS, now, STALE_MS);
  const soon = cache<SoonQuote[]>(SOON_TTL_MS, now, SOON_STALE_MS);
  const titles = cache<string>(TITLE_TTL_MS, now);

  /** A bet can be named without its event, so a title that doesn't load isn't a reason to hide it. */
  const titleOf = (ticker: string, timeoutMs: number) =>
    titles.get(ticker, async () => (await read(`/api/v1/event/${encodeURIComponent(ticker)}`, event, timeoutMs)).title).catch(() => null);

  async function load(wallet: string, timeoutMs: number): Promise<BetFacts[]> {
    const query = `wallet=${encodeURIComponent(wallet)}`;
    const [{ positions }, { activity }] = await Promise.all([
      read(`/api/v1/positions?${query}`, positionList, timeoutMs),
      read(`/api/v1/activity?${query}&limit=50`, activityList, timeoutMs),
    ]);
    const held = positions.filter(({ size }) => size > 0).sort((a, b) => (b.marketValueUsd ?? 0) - (a.marketValueUsd ?? 0)).slice(0, MOST_BETS);
    const wins = activity.filter(({ kind, blockTimestamp }) => kind === "redeem" && now() - blockTimestamp < WINS_FOR_MS);
    const names = new Map(await Promise.all([...new Set([...held, ...wins].map(({ eventTicker }) => eventTicker))].map(async (ticker) => [ticker, await titleOf(ticker, timeoutMs)] as const)));
    return [...held.map((one) => openBet(one, names.get(one.eventTicker) ?? null)), ...wins.flatMap((one) => wonBet(one, names.get(one.eventTicker) ?? null) ?? [])];
  }

  return {
    bets: (wallet, timeoutMs = 4_000) => bets.get(wallet, () => load(wallet, timeoutMs)),
    soon: async (timeoutMs = 4_000) => {
      const quotes = await soon.get("crypto", async () => soonQuotes((await read("/api/v1/events?category=crypto&status=active&withNestedMarkets=true&limit=40", eventList, timeoutMs)).events, now()));
      return quotes.filter(({ closesAt }) => closesAt > now());
    },
  };
}
