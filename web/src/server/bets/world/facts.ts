/** World's answers in the shape that the voice and the site know. */

import { betName } from "@/core/bets/names";
import type { SoonQuote } from "@/core/bets/soon";
import type { BetFacts } from "@/core/bets/types";
import type { WorldActivity, WorldEvents, WorldPosition } from "./schema";

const UP_OR_DOWN = /^(\w+) price up in next (\d+) min/i;
const inWords = (minutes: number) => (minutes === 60 ? "an hour" : `${minutes} minutes`);

/** What a bet is on, the way it's said: "NY Islanders, in COL Avalanche vs NY Islanders", "SOL going up within an hour". */
export function worldName(event: string | null, market: string, yes: boolean): string {
  const soon = UP_OR_DOWN.exec(market);
  if (soon) return `${soon[1]} going ${yes ? "up" : "down"} within ${inWords(Number(soon[2]))}`;
  // Some markets are a whole question by themselves.
  if (!event || market.trim().endsWith("?")) return betName(market, yes ? "yes" : "no", true);
  return betName(event, market, yes);
}

type Named = Pick<WorldPosition, "marketTicker" | "marketTitle" | "outcome" | "outcomeMint">;
const base = (bet: Named, event: string | null) => ({ marketId: bet.marketTicker, spoken: worldName(event, bet.marketTitle, bet.outcome === "yes"), side: bet.outcome, venue: "World" as const, live: false, closesAt: null });

export function openBet(position: WorldPosition, event: string | null): BetFacts {
  const decided = position.status === "determined";
  return {
    ...base(position, event),
    id: position.outcomeMint,
    contracts: position.size,
    avgPrice: position.avgEntryPrice ?? 0,
    // Once the result is in, the last price means nothing, and World pays out by itself.
    price: decided ? null : position.markPrice,
    costUsd: position.costBasisUsd,
    valueUsd: decided ? null : position.marketValueUsd,
    pnlUsd: decided ? null : position.unrealizedPnlUsd,
    payoutUsd: position.size,
    status: "open",
    ...(!decided && position.markPrice === null && { unpriced: true }),
  };
}

/** A payout. Null for trades, losses and anything that paid nothing. */
export function wonBet(row: WorldActivity, event: string | null): BetFacts | null {
  if (row.kind !== "redeem" || !row.totalUsd) return null;
  return {
    ...base(row, event),
    id: `${row.signature}:${row.eventIndex}`,
    contracts: row.outcomeAmount,
    avgPrice: row.avgEntryPrice ?? 0,
    price: null,
    costUsd: (row.avgEntryPrice ?? 0) * row.outcomeAmount,
    valueUsd: null,
    pnlUsd: row.realizedPnlUsd,
    payoutUsd: row.totalUsd,
    status: "won",
    decidedAt: row.blockTimestamp,
  };
}

const TITLE = /^(\w+) Up or Down - (\d+) Minutes?$/i;
const BEAT = /\$\s*([\d,]+(?:\.\d+)?)/;

/** The middle of what buyers and sellers ask, or the one side there is. */
const middle = (bid: number | null, ask: number | null) => (bid !== null && ask !== null ? (bid + ask) / 2 : (bid ?? ask));

/** World's "up or down" markets that are running now. */
export function soonQuotes(events: WorldEvents, now: number): SoonQuote[] {
  return events.flatMap(({ title, markets }) => {
    const what = TITLE.exec(title.trim());
    const market = markets?.find(({ status, openTime, closeTime }) => status === "active" && openTime !== null && openTime <= now && closeTime !== null && closeTime > now);
    const up = market && middle(market.yesBid, market.yesAsk);
    const beat = Number(BEAT.exec(market?.yesSubTitle ?? "")?.[1].replace(/,/g, ""));
    if (!what || !market || up === null || up === undefined || !(beat > 0)) return [];
    return [{ symbol: what[1].toUpperCase(), minutes: Number(what[2]), up, beat, closesAt: market.closeTime! }];
  });
}
