/** What the voice says about bets and cover. */

import { money, price } from "../speak/numbers";
import { upOrDown } from "../speak/sentences";
import type { AccountFacts } from "../types";
import { payoutOf, type BetFacts, type Cover } from "./types";

export const NO_BETS = "You have no open bets on prediction markets.";
export const NO_COVER = "I can't find a market that would cover this position right now.";
export const COVER_ONLY_PLAY = "I can only buy cover with play money.";
const MOST_SAID = 2;

const openBets = (count: number) => (count === 1 ? "one open bet" : `${count} open bets`);

/** "You won $20 on World, with ANA Ducks, in WPG Jets vs ANA Ducks." */
export const wonLine = ({ payoutUsd, spoken, venue }: BetFacts) => `You won ${money(payoutUsd)} ${venue ? `on ${venue}, with` : "on"} ${spoken}.`;

export function betLine(bet: BetFacts): string {
  const bets = bet.venue ? `${bet.venue} bet` : "bet";
  if (bet.status === "won") return wonLine(bet);
  if (bet.status === "lost") return `Your ${bets} on ${bet.spoken} lost.`;
  const worth = bet.valueUsd === null ? "" : ` is worth ${money(bet.valueUsd)}`;
  const change = bet.pnlUsd === null ? "" : `, ${upOrDown(bet.pnlUsd)}`;
  if (worth) return `Your ${bets} on ${bet.spoken}${worth}${change}.`;
  return bet.unpriced ? `I can't get the price of your ${bets} on ${bet.spoken} right now.` : `Your ${bets} on ${bet.spoken} is waiting for its result.`;
}

/** "You have 3 open bets, worth $120 in all, up $15." and the first two of them. */
export function betsSummary({ bets = [] }: Pick<AccountFacts, "bets">): string {
  if (bets.length === 0) return NO_BETS;
  const open = bets.filter((bet) => bet.status === "open");
  const settled = bets.filter((bet) => bet.status !== "open");
  const parts: string[] = [];
  if (open.length > 1) {
    const value = open.reduce((sum, bet) => sum + (bet.valueUsd ?? 0), 0);
    const pnl = open.reduce((sum, bet) => sum + (bet.pnlUsd ?? 0), 0);
    parts.push(`You have ${openBets(open.length)}, worth ${money(value)} in all, ${upOrDown(pnl)}.`);
  }
  parts.push(...open.slice(0, MOST_SAID).map(betLine));
  if (open.length > MOST_SAID) parts.push("The rest are on your Margin Call page.");
  parts.push(...settled.slice(0, MOST_SAID).map(betLine));
  return parts.join(" ");
}

/** Offered while a position rides: a bet that pays if the price keeps going. */
export function coverOffer(cover: Cover, usd: number): string {
  const timing = cover.beforeLiquidation ? "That's before your liquidation price." : "That's past your liquidation price, so it softens the fall but doesn't stop it.";
  const bet = cover.pretend ? "a bet, priced for this crash," : "a bet on Jupiter";
  return `Want cover while it rides? For ${money(usd)} of play money, I can buy ${bet} that pays ${money(payoutOf(usd, cover.price))} if ${cover.spoken}. ${timing} Press 1 or say yes.`;
}

export const coverDone = (cover: Cover, payoutUsd: number) => `Done. ${cover.beforeLiquidation ? "You're covered:" : "You get"} ${money(payoutUsd)} if ${cover.spoken}.`;

export const COVER_FAILED = "I couldn't buy the cover, so nothing was changed.";

/** For a real account, which we can't bet for. */
export const coverInfo = (cover: Cover) =>
  `If you want cover, Jupiter has a bet that pays a dollar a contract if ${cover.spoken}. Right now it costs ${price(cover.price)} a contract. It's on your Margin Call page.`;
