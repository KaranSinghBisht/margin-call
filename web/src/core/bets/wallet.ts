/** Play-money bets, kept apart from the margin like a wallet next to an exchange account. Pure: every change returns a new account. */

import type { PlayAccount, TradedBy } from "../play/account";
import type { BetFacts } from "./types";

export const BET_START_USD = 200;
const KEPT_RESULTS = 5;
const SMALLEST_USD = 1;

export type BetSide = "yes" | "no";

export interface PlayBet {
  /** The market and the side: one bet per side of a market, like a position. */
  id: string;
  marketId: string;
  spoken: string;
  side: BetSide;
  contracts: number;
  costUsd: number;
  at: number;
  by: TradedBy;
  closesAt: number | null;
}

export interface BetResult {
  spoken: string;
  won: boolean;
  payoutUsd: number;
  at: number;
}

/** What a market says now. `sell` is what one contract of each side would sell for. */
export interface BetMarket {
  open: boolean;
  /** "yes" or "no" once it's decided. */
  result: BetSide | null;
  sell: Record<BetSide, number>;
  live: boolean;
  closesAt: number | null;
}

export interface NewBet {
  marketId: string;
  spoken: string;
  side: BetSide;
  usd: number;
  /** What one contract of that side costs, from 0 to 1. */
  price: number;
  closesAt: number | null;
  by: TradedBy;
}

export const betCash = (account: PlayAccount) =>
  account.betCashUsd ?? BET_START_USD;
export const playBets = (account: PlayAccount) => account.bets ?? [];

/** Null if the wallet can't pay for it, or the price makes no sense. */
export function placeBet(
  account: PlayAccount,
  bet: NewBet,
  now: number,
): PlayAccount | null {
  const cash = betCash(account);
  if (
    !(bet.usd >= SMALLEST_USD) ||
    bet.usd > cash + 1e-9 ||
    !(bet.price > 0 && bet.price < 1)
  )
    return null;
  const id = `${bet.marketId}:${bet.side}`;
  const contracts = bet.usd / bet.price;
  const held = playBets(account).find((one) => one.id === id);
  const merged: PlayBet = held
    ? {
        ...held,
        contracts: held.contracts + contracts,
        costUsd: held.costUsd + bet.usd,
        at: now,
      }
    : {
        id,
        marketId: bet.marketId,
        spoken: bet.spoken,
        side: bet.side,
        contracts,
        costUsd: bet.usd,
        at: now,
        by: bet.by,
        closesAt: bet.closesAt,
      };
  const others = playBets(account).filter((one) => one.id !== id);
  return { ...account, betCashUsd: cash - bet.usd, bets: [merged, ...others] };
}

/** Sells a whole bet at the price of this moment. Null if there's no such bet. */
export function sellBet(
  account: PlayAccount,
  id: string,
  price: number,
): PlayAccount | null {
  const bet = playBets(account).find((one) => one.id === id);
  if (!bet || !(price >= 0 && price <= 1)) return null;
  return {
    ...account,
    betCashUsd: betCash(account) + bet.contracts * price,
    bets: playBets(account).filter((one) => one.id !== id),
  };
}

/** Pays out the bets on markets that have been decided. Returns the same account if there are none. */
export function settleBets(
  account: PlayAccount,
  markets: Record<string, BetMarket>,
  now: number,
): PlayAccount {
  const decided = playBets(account).filter(
    (bet) => markets[bet.marketId]?.result,
  );
  if (decided.length === 0) return account;
  const results = decided.map((bet): BetResult => {
    const won = markets[bet.marketId].result === bet.side;
    return {
      spoken: bet.spoken,
      won,
      payoutUsd: won ? bet.contracts : 0,
      at: now,
    };
  });
  const paid = results.reduce((sum, result) => sum + result.payoutUsd, 0);
  return {
    ...account,
    betCashUsd: betCash(account) + paid,
    bets: playBets(account).filter((bet) => !decided.includes(bet)),
    betResults: [...results, ...(account.betResults ?? [])].slice(
      0,
      KEPT_RESULTS,
    ),
  };
}

/** The bets in the shape that the voice and the site know: open ones at today's prices, then recent results. */
export function playBetFacts(
  account: PlayAccount,
  markets: Record<string, BetMarket>,
): BetFacts[] {
  const open = playBets(account).map((bet): BetFacts => {
    const market = markets[bet.marketId];
    const price = market?.open ? market.sell[bet.side] : null;
    const valueUsd = price === null ? null : bet.contracts * price;
    return {
      id: bet.id,
      marketId: bet.marketId,
      spoken: bet.spoken,
      side: bet.side,
      contracts: bet.contracts,
      avgPrice: bet.costUsd / bet.contracts,
      price,
      costUsd: bet.costUsd,
      valueUsd,
      pnlUsd: valueUsd === null ? null : valueUsd - bet.costUsd,
      payoutUsd: bet.contracts,
      status: "open",
      live: market?.live ?? false,
      closesAt: market?.closesAt ?? bet.closesAt,
      ...(market ? {} : { unpriced: true }),
    };
  });
  const done = (account.betResults ?? []).map((result): BetFacts => ({
    id: `result-${result.at}-${result.spoken}`,
    marketId: "",
    spoken: result.spoken,
    side: "yes",
    contracts: result.payoutUsd,
    avgPrice: 0,
    price: null,
    costUsd: 0,
    valueUsd: null,
    pnlUsd: null,
    payoutUsd: result.payoutUsd,
    status: result.won ? "won" : "lost",
    live: false,
    closesAt: null,
  }));
  return [...open, ...done];
}
