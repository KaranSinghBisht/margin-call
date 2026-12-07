/** Someone's bets and cover, added to their account. Bets are extra: if Jupiter can't be read in time, the account goes on without them. */

import { isAddress } from "@solana/kit";
import type { AccountFacts, PlayAccount } from "@/core";
import type { OddsQuote } from "@/core/bets/odds";
import type { BetFacts, Cover } from "@/core/bets/types";
import { reportError } from "../log";
import type { Services } from "../services";
import { atMost, coverFor } from "./cover";
import { ladderFor } from "./ladder";
import { liveBet, sortBets } from "./facts";
import { seePlayBets } from "./play";

type Needed = Pick<Services, "store" | "phoenix" | "now" | "jupiter">;

/** The real bets of a wallet, open ones first. Undefined when they can't be read in time. */
export async function walletBets({ jupiter }: Needed, wallet: string, waitMs: number): Promise<BetFacts[] | undefined> {
  if (!isAddress(wallet)) return undefined;
  const positions = await atMost(jupiter.positions(wallet), waitMs);
  return positions ? sortBets(positions.flatMap((position) => liveBet(position) ?? [])) : undefined;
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
export async function withBets(services: Needed, user: string, facts: AccountFacts, play: PlayAccount | null, waitMs: number, onlyBets = false): Promise<AccountFacts> {
  const { jupiter, now } = services;
  const extras = onlyBets ? Promise.resolve<[Cover[], OddsQuote[]]>([[], []]) : Promise.all([coverFor(jupiter, facts, now(), waitMs), ladderFor(jupiter, facts, waitMs)]);
  const [bets, [cover, odds]] = await Promise.all([betsOf(services, user, play, waitMs), extras]);
  return { ...facts, ...(bets && { bets }), ...(cover.length > 0 && { cover }), ...(odds.length > 0 && { odds }) };
}
