/** Someone's bets and cover, added to their account. Bets are extra: if Jupiter can't be read in time, the account goes on without them. */

import { isAddress } from "@solana/kit";
import type { AccountFacts, PlayAccount } from "@/core";
import type { OddsQuote } from "@/core/bets/odds";
import type { SoonQuote } from "@/core/bets/soon";
import type { BetFacts, Cover } from "@/core/bets/types";
import { reportError } from "../log";
import type { Services } from "../services";
import { atMost, coverFor } from "./cover";
import { ladderFor } from "./ladder";
import { liveBet, sortBets } from "./facts";
import { seePlayBets } from "./play";
import { forPlay } from "./pretend";

type Needed = Pick<Services, "store" | "phoenix" | "now" | "jupiter" | "world">;

/** The real bets of a wallet on Jupiter and World, open ones first. Undefined when neither can be read in time. */
export const walletBets = async (services: Needed, wallet: string, waitMs: number): Promise<BetFacts[] | undefined> => (await readWallet(services, wallet, waitMs))?.bets;

/** The same, and whether every market has answered. If one hasn't, a bet that's missing may still be there. */
export async function readWallet({ jupiter, world }: Needed, wallet: string, waitMs: number): Promise<{ bets: BetFacts[]; complete: boolean } | undefined> {
  if (!isAddress(wallet)) return undefined;
  const [onJupiter, onWorld] = await Promise.all([atMost(jupiter.positions(wallet), waitMs), world && atMost(world.bets(wallet), waitMs)]);
  if (!onJupiter && !onWorld) return undefined;
  const bets = sortBets([...(onJupiter ?? []).flatMap((position) => liveBet(position) ?? []), ...(onWorld ?? [])]);
  return { bets, complete: onJupiter !== null && (!world || onWorld !== null) };
}

async function betsOf(services: Needed, user: string, play: PlayAccount | null, waitMs: number): Promise<BetFacts[] | undefined> {
  try {
    return play ? sortBets(await seePlayBets(services, user, play, waitMs)) : await walletBets(services, user, waitMs);
  } catch (error) {
    reportError("reading bets", error);
    return undefined;
  }
}

/** The account with its bets, its cover and the odds of price levels. `play` is the play account when that's the one in question. */
export async function withBets(all: Needed, user: string, facts: AccountFacts, play: PlayAccount | null, waitMs: number, onlyBets = false): Promise<AccountFacts> {
  const services = play ? forPlay(all, play, facts) : all;
  const { jupiter, world, now } = services;
  const extras = onlyBets
    ? Promise.resolve<[Cover[], OddsQuote[], SoonQuote[]]>([[], [], []])
    : Promise.all([coverFor(jupiter, facts, now(), waitMs), ladderFor(jupiter, facts, waitMs), world ? atMost(world.soon(), waitMs).then((quotes) => quotes ?? []) : []]);
  const [bets, [cover, odds, soon]] = await Promise.all([betsOf(services, user, play, waitMs), extras]);
  return { ...facts, ...(bets && { bets }), ...(cover.length > 0 && { cover }), ...(odds.length > 0 && { odds }), ...(soon.length > 0 && { soon }) };
}
