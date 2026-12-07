/** A play-money account at Phoenix's live prices. Pure: every change returns a new account. */

import type { BetResult, PlayBet } from "../bets/wallet";
import type { AccountFacts, PositionFacts, Quote, Side } from "../types";
import { distancePct, liquidationPrice, mostToAdd, signOf, toLots } from "./margin";

export const START_USD = 1_000;
/** What the play guard does without being asked, like the one on-chain. */
export const PLAY_ACT_LINE_PCT = 2;
const KEPT_TRADES = 30;
/** Liquidators buy below the market. */
const LIQUIDATION_LOSS = 0.01;

/** Who made a trade. */
export type TradedBy = "site" | "call" | "guard" | "liquidation";

export interface PlayTrade {
  at: number;
  symbol: string;
  /** The change in size: positive bought, negative sold. */
  change: number;
  price: number;
  /** Profit or loss that this trade locked in, after its fee. */
  resultUsd: number;
  by: TradedBy;
}

export interface PlayAccount {
  /** Deposits plus everything won and lost so far. */
  cashUsd: number;
  /** By market. Sizes are negative for shorts. */
  positions: Record<string, { size: number; entry: number }>;
  /** Newest first. */
  trades: PlayTrade[];
  /** Moves every price for this account only, so that anyone can see what happens in a crash. 0 is the real market. */
  pretendPct: number;
  /** The play guard leaves the account alone until then. */
  holdUntil: number;
  /** Play money for prediction markets, apart from the margin. Missing on accounts from before bets. */
  betCashUsd?: number;
  bets?: PlayBet[];
  /** The latest bets that were decided, newest first. */
  betResults?: BetResult[];
}

export const newPlayAccount = (): PlayAccount => ({ cashUsd: START_USD, positions: {}, trades: [], pretendPct: 0, holdUntil: 0 });

/** The prices this account sees. */
export const pricesFor = ({ pretendPct }: PlayAccount, quotes: Quote[]): Quote[] =>
  pretendPct === 0 ? quotes : quotes.map((quote) => ({ ...quote, price: quote.price * (1 + pretendPct / 100) }));

export class NoPrice extends Error {}

/** The account in the shape that the voice and the site know. Throws `NoPrice` if one of its markets has none. */
export function playFacts(account: PlayAccount, quotes: Quote[], owner: string, now: number): AccountFacts {
  const markets = pricesFor(account, quotes);
  const held = Object.entries(account.positions).map(([symbol, { size, entry }]) => {
    const quote = markets.find((market) => market.symbol === symbol);
    if (!quote) throw new NoPrice(`no price for ${symbol}`);
    const value = Math.abs(size) * quote.price;
    return { quote, size, entry, value, pnl: size * (quote.price - entry), maintenance: value * quote.maintenance };
  });
  const pnlUsd = held.reduce((sum, { pnl }) => sum + pnl, 0);
  const maintenanceUsd = held.reduce((sum, { maintenance }) => sum + maintenance, 0);
  const equityUsd = account.cashUsd + pnlUsd;
  const positions = held.map(({ quote, size, entry, value, pnl, maintenance }): PositionFacts => {
    const liquidation = liquidationPrice(size, quote.price, equityUsd, maintenanceUsd - maintenance, quote.maintenance);
    return {
      symbol: quote.symbol,
      spoken: quote.spoken,
      assetId: quote.assetId,
      side: size > 0 ? "long" : "short",
      size: Math.abs(size),
      entryPrice: entry,
      markPrice: quote.price,
      notionalUsd: value,
      pnlUsd: pnl,
      pnlPct: ((quote.price - entry) / entry) * 100 * Math.sign(size),
      liquidationPrice: liquidation,
      distancePct: equityUsd <= maintenanceUsd ? 0 : distancePct(size, quote.price, liquidation),
      // Play money isn't charged any.
      fundingUsd: 0,
      hasStopLoss: false,
    };
  });
  positions.sort((a, b) => (a.distancePct ?? Infinity) - (b.distancePct ?? Infinity) || b.notionalUsd - a.notionalUsd);
  return { source: "play", wallet: owner, asOf: now, collateralUsd: account.cashUsd, equityUsd, pnlUsd, maintenanceUsd, positions, markets, ...(account.pretendPct !== 0 && { pretendPct: account.pretendPct }) };
}

interface Fill {
  symbol: string;
  change: number;
  price: number;
  fee: number;
  by: TradedBy;
  now: number;
}

/** Changes one position at a price. Never past zero: a trade either adds or takes away. */
function fill(account: PlayAccount, { symbol, change, price, fee, by, now }: Fill): PlayAccount {
  const old = account.positions[symbol] ?? { size: 0, entry: price };
  const adds = old.size === 0 || Math.sign(change) === Math.sign(old.size);
  const size = Number((old.size + change).toFixed(8));
  const entry = adds ? (old.size * old.entry + change * price) / (old.size + change) : old.entry;
  const resultUsd = (adds ? 0 : -change * (price - old.entry)) - Math.abs(change) * price * fee;
  const positions = { ...account.positions, [symbol]: { size, entry } };
  if (size === 0) delete positions[symbol];
  const trade: PlayTrade = { at: now, symbol, change, price, resultUsd, by };
  return { ...account, cashUsd: account.cashUsd + resultUsd, positions, trades: [trade, ...account.trades].slice(0, KEPT_TRADES) };
}

export interface PlayOrder {
  symbol: string;
  side: Side;
  size: number;
  by: TradedBy;
}

/** Opens a position or adds to one. Null if the account can't carry it, or holds the opposite side. */
export function buy(account: PlayAccount, quotes: Quote[], { symbol, side, size, by }: PlayOrder, now: number): PlayAccount | null {
  const facts = playFacts(account, quotes, "", now);
  const quote = facts.markets?.find((market) => market.symbol === symbol);
  const held = account.positions[symbol];
  if (!quote || (held && Math.sign(held.size) !== signOf(side))) return null;
  const lots = toLots(size, quote.decimals);
  if (!(lots > 0) || lots > mostToAdd(facts, quote)) return null;
  return fill(account, { symbol, change: signOf(side) * lots, price: quote.price, fee: quote.fee, by, now });
}

/** Sells a share of a position, rounded up to a whole lot like the guard does. Null if there is none. */
export function reduce(account: PlayAccount, quotes: Quote[], symbol: string, bps: number, by: TradedBy, now: number): PlayAccount | null {
  const held = account.positions[symbol];
  const quote = pricesFor(account, quotes).find((market) => market.symbol === symbol);
  if (!held || !quote || !(bps >= 1 && bps <= 10_000)) return null;
  const step = 10 ** quote.decimals;
  const lots = Math.min(Math.abs(held.size), Math.ceil((Math.abs(held.size) * step * bps) / 10_000 - 1e-6) / step);
  return fill(account, { symbol, change: -Math.sign(held.size) * lots, price: quote.price, fee: quote.fee, by, now });
}

/** Closes everything if the account is below its maintenance margin, as Phoenix would. Otherwise returns the same account. */
export function liquidateIfDue(account: PlayAccount, quotes: Quote[], now: number): PlayAccount {
  const facts = playFacts(account, quotes, "", now);
  if (facts.positions.length === 0 || facts.equityUsd > facts.maintenanceUsd) return account;
  const closed = facts.positions.reduce((left, { symbol, side, size, markPrice }) => {
    const price = markPrice * (1 - signOf(side) * LIQUIDATION_LOSS);
    return fill(left, { symbol, change: -signOf(side) * size, price, fee: 0, by: "liquidation", now });
  }, account);
  return { ...closed, cashUsd: Math.max(0, closed.cashUsd) };
}
