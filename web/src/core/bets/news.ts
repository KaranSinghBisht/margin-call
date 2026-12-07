/** What about someone's bets is worth a call: a win they haven't heard about, or a big swing. Pure. */

import { money, price } from "../speak/numbers";
import { upOrDown } from "../speak/sentences";
import { wonLine } from "./speak";
import type { BetFacts } from "./types";

export interface BetNotes {
  /** The price of each open bet when it was last told about, or first seen. */
  prices: Record<string, number>;
  /** Wins that have been told about. */
  told: string[];
}

/** A move this large in a contract's price, in dollars, is worth a call. */
export const SWING = 0.2;
const KEPT_TOLD = 50;
/** An older win isn't worth a call, for example one from before we could see it. */
const NEWS_FOR_MS = 2 * 3600_000;

export interface BetNews {
  /** What to open the call with, or null when there's nothing to tell. */
  said: string | null;
  notes: BetNotes;
}

const swung = (bet: BetFacts, from: number) =>
  `Your ${bet.venue ? `${bet.venue} bet` : "bet"} on ${bet.spoken} has moved from ${price(from)} to ${price(bet.price ?? from)} a contract. It's worth ${money(bet.valueUsd ?? 0)} now, ${upOrDown(bet.pnlUsd ?? 0)}.`;

/** One piece of news at a time, a win first. Bets seen for the first time are only noted. */
export function betNews(bets: BetFacts[], before: BetNotes | null, now: number): BetNews {
  // At the first look, old wins aren't news.
  const notes = before ?? { prices: {}, told: bets.filter((bet) => bet.status === "won").map((bet) => bet.id) };
  const win = bets.find((bet) => bet.status === "won" && !notes.told.includes(bet.id) && now - (bet.decidedAt ?? now) < NEWS_FOR_MS);
  const prices = { ...notes.prices };
  for (const bet of bets) if (bet.price !== null && prices[bet.id] === undefined) prices[bet.id] = bet.price;
  // Bets that are gone don't need a price any more.
  for (const id of Object.keys(prices)) if (!bets.some((bet) => bet.id === id)) delete prices[id];
  if (win) return { said: wonLine(win), notes: { prices, told: [win.id, ...notes.told].filter((id, index) => index < KEPT_TOLD || bets.some((bet) => bet.id === id)) } };
  const moved = bets.find((bet) => bet.status === "open" && bet.price !== null && Math.abs(bet.price - prices[bet.id]) >= SWING - 1e-9);
  if (!moved || moved.price === null) return { said: null, notes: { ...notes, prices } };
  return { said: swung(moved, prices[moved.id]), notes: { told: notes.told, prices: { ...prices, [moved.id]: moved.price } } };
}
