/** Turns Phoenix's trader snapshot into the facts the voice speaks from. */

import { isolatedName, isolatedSymbol } from "@/core/names";
import type { AccountFacts, PositionFacts } from "@/core/types";
import { KnownError } from "../log";
import type { Subaccount, TraderState } from "./schema";

const QUOTE_LOTS_PER_USD = 1e6;
/** Below maintenance margin: Phoenix can close the account at any moment. */
const PAST_LIQUIDATION = new Set(["liquidatable", "backstopLiquidatable", "highRisk"]);

export interface Market {
  symbol: string;
  spoken: string;
  assetId: number;
  baseLotsDecimals: number;
  orderbook: string;
  splines: string;
  /** Null when it can't be traded in cross margin right now. */
  rules: { maxLeverage: number; maintenance: number; fee: number } | null;
}

/** Where a position lives on-chain. */
export interface Holding {
  /** The market's own symbol. The facts add "(isolated 1)" outside cross margin. */
  market: string;
  subaccount: number;
  /** Phoenix's own count, negative for a short. */
  lots: number;
}

export interface Account {
  facts: AccountFacts;
  /** One for each of `facts.positions`, in the same order. */
  holdings: Holding[];
  /** Every trader account of the wallet, with or without positions. 0 is cross margin. */
  subaccounts: number[];
  pdaIndex: number;
}

type Held = { position: PositionFacts; holding: Holding };

/** Null when the wallet has no Phoenix account. */
export function toAccount(state: TraderState, markets: ReadonlyMap<string, Market>, now: number): Account | null {
  const { subaccounts, capabilities } = state.snapshot;
  if (subaccounts.length === 0 || capabilities?.state === "uninitialized") return null;
  const held = subaccounts.flatMap((subaccount) => positionsIn(subaccount, markets)).map(nameTwins).sort(nearestFirst);
  const total = (pick: (subaccount: Subaccount) => number) => subaccounts.reduce((sum, subaccount) => sum + pick(subaccount), 0);
  const collateral = (subaccount: Subaccount) => subaccount.collateral / QUOTE_LOTS_PER_USD;
  return {
    facts: {
      source: "live",
      wallet: state.authority,
      asOf: now,
      collateralUsd: total(collateral),
      equityUsd: total((subaccount) => subaccount.margin?.portfolioValue ?? collateral(subaccount)),
      pnlUsd: total((subaccount) => subaccount.margin?.unrealizedPnl ?? 0),
      maintenanceUsd: total((subaccount) => subaccount.margin?.maintenanceMargin ?? 0),
      positions: held.map(({ position }) => position),
    },
    holdings: held.map(({ holding }) => holding),
    subaccounts: subaccounts.map((subaccount) => subaccount.subaccountIndex),
    pdaIndex: state.traderPdaIndex,
  };
}

/** A market can be held in cross margin and isolated at once. Then each needs its own spoken name, or "close my SOL" could hit the wrong one. */
function nameTwins(one: Held, _index: number, all: Held[]): Held {
  const { market, subaccount } = one.holding;
  if (subaccount === 0 || !all.some(({ holding }) => holding.market === market && holding.subaccount < subaccount)) return one;
  return { ...one, position: { ...one.position, spoken: isolatedName(one.position.spoken) } };
}

function nearestFirst(a: Held, b: Held): number {
  const distance = ({ position }: Held) => position.distancePct ?? Infinity;
  if (distance(a) !== distance(b)) return distance(a) - distance(b);
  return b.position.notionalUsd - a.position.notionalUsd;
}

function positionsIn(subaccount: Subaccount, markets: ReadonlyMap<string, Market>): Held[] {
  return subaccount.positions
    .filter((row) => row.basePositionLots !== 0)
    .map((row) => ({
      position: toPosition(row, subaccount, markets),
      holding: { market: row.symbol, subaccount: subaccount.subaccountIndex, lots: row.basePositionLots },
    }));
}

function toPosition(row: Subaccount["positions"][number], subaccount: Subaccount, markets: ReadonlyMap<string, Market>): PositionFacts {
  const market = markets.get(row.symbol);
  const value = subaccount.margin?.positions[row.symbol];
  // Leaving a position out, or guessing its distance, would be worse than saying we can't see the account.
  if (!market || !value || !subaccount.margin) throw new KnownError("Phoenix sent a position without its market or margin");
  const side = row.basePositionLots > 0 ? "long" : "short";
  const size = Math.abs(row.basePositionLots) / 10 ** market.baseLotsDecimals;
  const markPrice = Math.abs(value.positionValue) / size;
  const liquidationPrice = value.liquidationPrice > 0 ? value.liquidationPrice : null;
  const towardsUs = side === "long" ? 1 : -1;
  return {
    symbol: subaccount.subaccountIndex === 0 ? row.symbol : isolatedSymbol(row.symbol, subaccount.subaccountIndex),
    spoken: market.spoken,
    assetId: market.assetId,
    side,
    size,
    entryPrice: row.entryPriceUsd,
    markPrice,
    notionalUsd: Math.abs(value.positionValue),
    pnlUsd: value.positionValue + row.virtualQuotePositionLots / QUOTE_LOTS_PER_USD,
    pnlPct: row.entryPriceUsd > 0 ? ((markPrice - row.entryPriceUsd) / row.entryPriceUsd) * 100 * towardsUs : null,
    liquidationPrice,
    distancePct: distance(markPrice, liquidationPrice, towardsUs, PAST_LIQUIDATION.has(subaccount.margin.riskTier)),
    fundingUsd: row.accumulatedFundingQuoteLots / QUOTE_LOTS_PER_USD,
    hasStopLoss: hasStopLoss(row, subaccount),
  };
}

function distance(mark: number, liquidation: number | null, towardsUs: number, alreadyPast: boolean): number | null {
  if (alreadyPast) return 0;
  return liquidation === null ? null : Math.max(0, (((mark - liquidation) * towardsUs) / mark) * 100);
}

/** Triggers are moving from the position row to their own list, so look in both. */
function hasStopLoss(row: Subaccount["positions"][number], subaccount: Subaccount): boolean {
  const own = subaccount.triggers.find((trigger) => trigger.symbol === row.symbol);
  return [row, own].some((place) => place?.stopLossTriggers || place?.conditionalStopLossTriggers);
}
