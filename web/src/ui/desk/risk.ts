/** Whether the crash slider can get an account into danger, and what it would take. */

import { type AccountFacts, mostToAdd, playFacts, type Side } from "@/core";
import type { DeskView } from "@/server/app/desk";

/** How far the slider goes, in percent. */
export const LOWEST = -30;
export const HIGHEST = 20;

/** Positions worth this many times the account are 20 to 25% from liquidation. The slider reaches that, with some room to watch it come. */
const WORTH_WATCHING = 4;

/** The account as it would be if prices moved by this much, without asking the server. */
export function imagine({ facts, pretendPct }: Pick<DeskView, "facts" | "pretendPct">, pct: number): AccountFacts {
  if (pct === pretendPct) return facts;
  const real = (facts.markets ?? []).map((quote) => ({ ...quote, price: quote.price / (1 + pretendPct / 100) }));
  const positions = Object.fromEntries(facts.positions.map(({ symbol, side, size, entryPrice }) => [symbol, { size: side === "long" ? size : -size, entry: entryPrice }]));
  return playFacts({ cashUsd: facts.collateralUsd, positions, trades: [], pretendPct: pct, holdUntil: 0 }, real, facts.wallet, facts.asOf);
}

/** True if some position gets within `linePct` of liquidation somewhere on the slider. */
export const canSink = (view: Pick<DeskView, "facts" | "pretendPct">, linePct: number): boolean =>
  [LOWEST, HIGHEST].some((pct) => imagine(view, pct).positions.some(({ distancePct }) => distancePct !== null && distancePct <= linePct));

/** What to put in first, in dollars: enough that a crash means something. Later trades start small. */
export const firstStake = ({ equityUsd, positions }: AccountFacts): number => (positions.length > 0 ? 100 : Math.max(10, Math.floor((equityUsd * 0.8) / 10) * 10));

export interface Addition {
  symbol: string;
  side: Side;
  size: number;
  price: number;
}

/** How much more of the biggest position makes the account worth watching. Null when it can't carry any more. */
export function enoughToSink(facts: AccountFacts): Addition | null {
  const [biggest] = [...facts.positions].sort((a, b) => b.notionalUsd - a.notionalUsd);
  const quote = facts.markets?.find(({ symbol }) => symbol === biggest?.symbol);
  if (!biggest || !quote) return null;
  const open = facts.positions.reduce((sum, { notionalUsd }) => sum + notionalUsd, 0);
  const size = Math.min(mostToAdd(facts, quote), (facts.equityUsd * WORTH_WATCHING - open) / quote.price);
  return size > 0 ? { symbol: quote.symbol, side: biggest.side, size, price: quote.price } : null;
}
