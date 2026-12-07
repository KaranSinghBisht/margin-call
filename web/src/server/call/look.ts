/** Someone's account together with what protects it: what the voice may say, and what it may do. */

import { address, isAddress } from "@solana/kit";
import { PLAY_ACT_LINE_PCT, type AccountFacts, type Danger, type PlayAccount, type PositionScope } from "@/core";
import type { Guard } from "@/core/guard";
import type { GuardReading, GuardStatus } from "../guard/chain";
import type { AccountKind } from "../line/lines";
import type { Holding } from "../phoenix/facts";
import { lotsOf, seePlay } from "../play/play";
import type { Services } from "../services";

export interface Look {
  facts: AccountFacts;
  holdings: Holding[];
  /** Null when the guard isn't set up on this server, or there is no position to guard. */
  reading: GuardReading | null;
  /** Set when this is play money. Then everything is allowed, at any time. */
  play: PlayAccount | null;
}

/** Whose account, and which one. `user` is the wallet's address for anyone who signed in with one. */
export interface Subject {
  user: string;
  account: AccountKind;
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

const rethrow = (error: unknown): never => {
  throw error;
};

/**
 * Null when there is no such account. Throws when Phoenix can't be reached, and when the guards can't be read, unless
 * `withoutGuards` settles for the positions alone.
 */
export async function look(
  services: Pick<Services, "phoenix" | "guard" | "store" | "now">,
  { user, account: kind }: Subject,
  pace: Pace,
  withoutGuards: (error: unknown) => null = rethrow,
): Promise<Look | null> {
  const { phoenix, guard } = services;
  if (kind === "play") {
    const { account, facts } = await seePlay(services, user, pace.phoenixMs);
    return playLook(account, facts);
  }
  if (!isAddress(user)) return null;
  const account = await phoenix.readAccount(user, pace.phoenixMs);
  if (!account) return null;
  const { facts, holdings, pdaIndex } = account;
  const used = [...new Set(holdings.map((holding) => holding.subaccount))].slice(0, MAX_GUARDS);
  const reading = guard && used.length > 0 ? await guard.read(address(user), used, pdaIndex, pace.guardMs).catch(withoutGuards) : null;
  return { facts, holdings, reading, play: null };
}

export function playLook(play: PlayAccount, facts: AccountFacts): Look {
  const lots = lotsOf(facts);
  return { facts, holdings: facts.positions.map(({ symbol }, index) => ({ market: symbol, subaccount: 0, lots: lots[index] })), reading: null, play };
}

export interface Guarded {
  status: GuardStatus;
  guard: Guard;
  /** The market's symbol on Phoenix. */
  market: string;
}

/** The trader account that a position is in. */
export const accountOf = ({ facts, holdings }: Look, symbol: string | null): number | undefined =>
  holdings[facts.positions.findIndex((position) => position.symbol === symbol)]?.subaccount;

/** The armed guard of a position, or null. */
export function guardOf({ facts, holdings, reading }: Look, symbol: string | null): Guarded | null {
  const holding = holdings[facts.positions.findIndex((position) => position.symbol === symbol)];
  const status = holding && reading?.guards.find((guard) => guard.subaccount === holding.subaccount);
  return status?.armed && status.guard ? { status, guard: status.guard, market: holding.market } : null;
}

export function scopesOf(seen: Look): Record<string, PositionScope> {
  const slot = seen.reading?.slot ?? BigInt(0);
  const { play } = seen;
  const scope = (symbol: string): PositionScope => {
    if (play) return { scope: "anytime", ...(seen.facts.asOf >= play.holdUntil && { actLinePct: PLAY_ACT_LINE_PCT }) };
    const guarded = guardOf(seen, symbol);
    if (!guarded) return { scope: "none" };
    const { anytime, callLineBps, actLineBps, backstopCutBps, holdUntilSlot } = guarded.guard;
    const actsAlone = backstopCutBps > 0 && slot > holdUntilSlot;
    return { scope: anytime ? "anytime" : "danger", callLinePct: callLineBps / 100, ...(actsAlone && { actLinePct: actLineBps / 100 }) };
  };
  return Object.fromEntries(seen.facts.positions.map(({ symbol }) => [symbol, scope(symbol)]));
}

/** How often each guard has acted, by subaccount. */
export const countsOf = ({ reading }: Look): Record<string, string> =>
  Object.fromEntries((reading?.guards ?? []).flatMap(({ subaccount, guard }) => (guard ? [[String(subaccount), String(guard.actions)]] : [])));

/** How close each trader account is to liquidation. Positions come closest first, so the first one of an account counts. */
export function distancesIn({ facts, holdings }: Look): Record<number, number> {
  const distances: Record<number, number> = {};
  facts.positions.forEach(({ distancePct }, index) => {
    if (distancePct !== null) distances[holdings[index].subaccount] ??= distancePct;
  });
  return distances;
}

/** The positions inside their call line, closest first. The phone and the guard each have one, and the wider one counts. */
export function dangersIn(seen: Look, callLinePct: number): Danger[] {
  const scopes = scopesOf(seen);
  return seen.facts.positions.flatMap(({ symbol, distancePct }, index) => {
    const line = Math.max(callLinePct, scopes[symbol]?.callLinePct ?? 0);
    return distancePct !== null && distancePct <= line ? [{ symbol, distancePct, account: seen.holdings[index].subaccount }] : [];
  });
}
