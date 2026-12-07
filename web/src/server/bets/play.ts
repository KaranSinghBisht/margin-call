/** Play-money bets: bought by voice or on the site, valued and paid out at Jupiter's prices. */

import type { ActionProblem, PlayAccount, TradedBy } from "@/core";
import { betName } from "@/core/bets/names";
import type { BetFacts, Cover } from "@/core/bets/types";
import type { PriceMarket } from "@/core/bets/cover";
import { placeBet, playBetFacts, playBets, sellBet, settleBets, type BetMarket, type BetSide, type PlayBet } from "@/core/bets/wallet";
import { changePlay, seePlay } from "../play/play";
import type { Services } from "../services";
import { atMost, findPriceMarket } from "./cover";
import { betMarket } from "./facts";
import { forPlay } from "./pretend";

type Needed = Pick<Services, "store" | "phoenix" | "now" | "jupiter">;

/** The offer named a payout. If the price has risen more than this since, the offer no longer holds. */
const SLIPPAGE = 1.1;
const READ_MS = 3_000;

const fromList = (market: PriceMarket): BetMarket => ({ open: market.open, result: null, sell: { yes: market.sellYes, no: market.sellNo }, live: false, closesAt: market.closesAt });

/** Today's state of the markets that some play bets are on, from lists already loaded where possible. Markets that can't be read in time are left out. */
async function marketsOf({ jupiter }: Needed, bets: PlayBet[], waitMs: number): Promise<Record<string, BetMarket>> {
  const entries = await Promise.all(
    bets.map(async ({ marketId }) => {
      const known = jupiter.known(marketId);
      // A list only says a market is closed, not who won, so a closed one is asked about.
      if (known?.open && known.sellYes + known.sellNo > 0) return [marketId, fromList(known)] as const;
      const read = await atMost(jupiter.market(marketId), waitMs);
      return [marketId, read && betMarket(read)] as const;
    }),
  );
  return Object.fromEntries(entries.flatMap(([id, market]) => (market ? [[id, market]] : [])));
}

/** Pays out whatever has been decided, then describes the bets. */
export async function seePlayBets(services: Needed, user: string, account: PlayAccount, waitMs: number): Promise<BetFacts[]> {
  const markets = await marketsOf(services, playBets(account), waitMs);
  if (settleBets(account, markets, services.now()) === account) return playBetFacts(account, markets);
  const { account: settled } = await changePlay(services, user, (now) => settleBets(now, markets, services.now()));
  return playBetFacts(settled, markets);
}

/** Our services at the prices that this account sees. */
async function playing(services: Needed, user: string): Promise<Needed> {
  const { account, facts } = await seePlay(services, user);
  return forPlay(services, account, facts);
}

/** Buys the cover that was offered, unless its price has risen too far since. */
export async function buyCover(all: Needed, user: string, cover: Cover, usd: number, by: TradedBy): Promise<ActionProblem | undefined> {
  const services = await playing(all, user);
  const market = await atMost(services.jupiter.market(cover.marketId), READ_MS);
  const price = market?.pricing?.buyYesPriceUsd;
  if (!market || market.status !== "open" || !price) return "failed";
  if (price > cover.price * SLIPPAGE) return "moved";
  const bet = { marketId: cover.marketId, spoken: cover.spoken, side: "yes" as const, usd, price, closesAt: cover.closesAt, by };
  const { changed } = await changePlay(services, user, (account) => placeBet(account, bet, services.now()));
  return changed ? undefined : "failed";
}

/** A bet placed on the site, on one of the price markets. False if it can't be placed. */
export async function placePlayBet(all: Needed, user: string, marketId: string, side: BetSide, usd: number): Promise<boolean> {
  const services = await playing(all, user);
  const market = await findPriceMarket(services.jupiter, marketId, READ_MS);
  const price = market && (side === "yes" ? market.buyYes : market.buyNo);
  if (!market?.open || !price) return false;
  const bet = { marketId, spoken: betName(market.event, market.title, side === "yes"), side, usd, price, closesAt: market.closesAt, by: "site" as const };
  const { changed } = await changePlay(services, user, (account) => placeBet(account, bet, services.now()));
  return changed;
}

/** Sells a play bet at the price of this moment. False if it can't be sold now. */
export async function sellPlayBet(all: Needed, user: string, id: string): Promise<boolean> {
  const { account, facts } = await seePlay(all, user);
  const services = forPlay(all, account, facts);
  const bet = playBets(account).find((one) => one.id === id);
  const market = bet && (await atMost(services.jupiter.market(bet.marketId), READ_MS));
  if (!bet || !market || market.status !== "open") return false;
  const price = betMarket(market)?.sell[bet.side];
  if (price === undefined) return false;
  const { changed } = await changePlay(services, user, (now) => sellBet(now, id, price));
  return changed;
}
