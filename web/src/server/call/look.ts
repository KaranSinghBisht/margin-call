/** A wallet's account together with its guards: what the voice may say, and what it may do. */

import { address } from "@solana/kit";
import type { AccountFacts, PositionScope } from "@/core";
import type { Guard } from "@/core/guard";
import type { GuardReading, GuardStatus } from "../guard/chain";
import type { Holding } from "../phoenix/facts";
import type { Services } from "../services";

export interface Look {
  facts: AccountFacts;
  holdings: Holding[];
  /** Null when the guard isn't set up on this server, or there is no position to guard. */
  reading: GuardReading | null;
}

/** Time for Phoenix's API, then for the guards on-chain. */
export interface Pace {
  phoenixMs: number;
  guardMs: number;
}

/** For the watcher, which has nobody waiting on the line. */
export const PATIENT: Pace = { phoenixMs: 5_000, guardMs: 4_000 };

/** The RPC reads at most 100 accounts at once, two for each guard. */
const MAX_GUARDS = 50;

/** Null when the wallet has no Phoenix account. Throws when Phoenix or the network can't be reached. */
export async function look({ phoenix, guard }: Pick<Services, "phoenix" | "guard">, wallet: string, pace: Pace): Promise<Look | null> {
  const account = await phoenix.readAccount(wallet, pace.phoenixMs);
  if (!account) return null;
  const { facts, holdings, pdaIndex } = account;
  const used = [...new Set(holdings.map((holding) => holding.subaccount))].slice(0, MAX_GUARDS);
  const reading = guard && used.length > 0 ? await guard.read(address(wallet), used, pdaIndex, pace.guardMs) : null;
  return { facts, holdings, reading };
}

export interface Guarded {
  status: GuardStatus;
  guard: Guard;
  /** The market's symbol on Phoenix. */
  market: string;
}

/** The armed guard of a position, or null. */
export function guardOf({ facts, holdings, reading }: Look, symbol: string | null): Guarded | null {
  const holding = holdings[facts.positions.findIndex((position) => position.symbol === symbol)];
  const status = holding && reading?.guards.find((guard) => guard.subaccount === holding.subaccount);
  return status?.armed && status.guard ? { status, guard: status.guard, market: holding.market } : null;
}

export function scopesOf(seen: Look): Record<string, PositionScope> {
  const scope = (symbol: string): PositionScope => {
    const guarded = guardOf(seen, symbol);
    if (!guarded) return { scope: "none" };
    return { scope: guarded.guard.anytime ? "anytime" : "danger", callLinePct: guarded.guard.callLineBps / 100 };
  };
  return Object.fromEntries(seen.facts.positions.map(({ symbol }) => [symbol, scope(symbol)]));
}

/** How often each guard has acted, by subaccount. */
export const countsOf = ({ reading }: Look): Record<string, string> =>
  Object.fromEntries((reading?.guards ?? []).flatMap(({ subaccount, guard }) => (guard ? [[String(subaccount), String(guard.actions)]] : [])));

/** The position closest to liquidation that is inside its call line. An armed guard's line comes before the phone's own setting. */
export function nearestDanger(facts: AccountFacts, scopes: Record<string, PositionScope>, callLinePct: number) {
  for (const { symbol, distancePct } of facts.positions) {
    if (distancePct !== null && distancePct <= (scopes[symbol]?.callLinePct ?? callLinePct)) return { symbol, distancePct };
  }
  return null;
}
