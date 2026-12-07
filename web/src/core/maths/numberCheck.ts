/**
 * Keeps a model's answer to numbers we actually have. Every number it says must be one of the account's
 * facts, as is or rounded the way the voice rounds. Anything else, and the answer isn't spoken.
 */

import { numbersIn } from "../hear/numbers";
import type { AccountFacts } from "../types";

export interface NumberCheck {
  ok: boolean;
  /** Numbers in the answer that aren't in the facts. */
  unknown: string[];
}

/** Amounts said without a digit. "Second" is left out: it's usually time. */
const VAGUE_AMOUNT = /\b(half|halves|halved|third|thirds|quarters?|doubled?|doubles|twice|tripled?|dozens?|tens|hundreds|thousands|millions)\b/i;
/** Digits from other scripts, fractions and the like, which the parser can't read. */
const ODD_DIGIT = /(?![0-9])\p{N}/u;

function factValues(facts: AccountFacts): number[] {
  const account = [facts.collateralUsd, facts.equityUsd, facts.pnlUsd, facts.maintenanceUsd, facts.positions.length];
  const positions = facts.positions.flatMap((position) => [
    position.size,
    position.entryPrice,
    position.markPrice,
    position.notionalUsd,
    position.pnlUsd,
    position.pnlPct,
    position.liquidationPrice,
    position.distancePct,
    position.fundingUsd,
  ]);
  // Titles of bets carry numbers too: "Solana dips to $50 in 2026".
  const inTitle = (spoken: string) => numbersIn(spoken).map(({ value }) => value);
  const bets = (facts.bets ?? []).flatMap((bet) => [bet.contracts, bet.costUsd, bet.valueUsd, bet.pnlUsd, bet.payoutUsd, bet.price, bet.avgPrice, ...inTitle(bet.spoken)]);
  const cover = (facts.cover ?? []).flatMap((one) => [one.level, one.price, ...inTitle(one.spoken)]);
  const counts = facts.bets ? [facts.bets.length] : [];
  return [...account, ...positions, ...bets, ...cover, ...counts].filter((value): value is number => value !== null && Number.isFinite(value));
}

/** The value itself and every rounding a listener would accept as the same number. */
function roundings(value: number): number[] {
  const abs = Math.abs(value);
  const decimals = [0, 1, 2, 3, 4].map((places) => Number(abs.toFixed(places)));
  const steps = [10, 100, 1_000, 10_000, 100_000].filter((step) => abs >= step * 10).map((step) => Math.round(abs / step) * step);
  const cents = abs < 1 ? [Number((abs * 100).toFixed(0)), Number((abs * 100).toFixed(1)), Number((abs * 100).toFixed(2))] : [];
  const millions = abs >= 1_000_000 ? [Number((abs / 1_000_000).toFixed(1)) * 1_000_000, Number((abs / 1_000_000).toFixed(2)) * 1_000_000] : [];
  return [abs, ...decimals, ...steps, ...cents, ...millions];
}

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

/** "One of them" isn't a number claim; "one percent" is. */
const isCountingOne = (value: number, unit: string | null, raw: string) => value === 1 && unit === null && raw === "one";

export function checkNumbers(answer: string, facts: AccountFacts): NumberCheck {
  const allowed = factValues(facts).flatMap(roundings);
  const unknown = numbersIn(answer)
    .filter(({ value, unit, raw }) => !isCountingOne(value, unit, raw))
    .filter(({ value }) => !allowed.some((candidate) => same(value, candidate)))
    .map(({ raw }) => raw);
  const unreadable = VAGUE_AMOUNT.exec(answer) ?? ODD_DIGIT.exec(answer);
  if (unreadable) unknown.push(unreadable[0]);
  return { ok: unknown.length === 0, unknown };
}
