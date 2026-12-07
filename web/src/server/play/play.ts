/** Play accounts: play money, Phoenix's live prices and rules. Everyone has one, whether they have signed in or are just looking. */

import { buy, liquidateIfDue, MARKET_NAMES, newPlayAccount, playFacts, reduce, signedSize, type AccountFacts, type Action, type ActionProblem, type PlayAccount, type Quote, type TradedBy } from "@/core";
import { KnownError } from "../log";
import type { Services } from "../services";

type Needed = Pick<Services, "store" | "phoenix" | "now">;

const KEEP_SECONDS = 90 * 24 * 3600;
const ROUNDS = 8;
export const playKey = (user: string) => `play:${user}`;

export interface SeenPlay {
  account: PlayAccount;
  facts: AccountFacts;
}

/** The markets that the voice has a name for. */
async function tradable({ phoenix }: Needed, timeoutMs?: number): Promise<Quote[]> {
  const quotes = await phoenix.quotes(timeoutMs);
  const order = [...MARKET_NAMES.keys()];
  return quotes.filter(({ symbol }) => MARKET_NAMES.has(symbol)).sort((a, b) => order.indexOf(a.symbol) - order.indexOf(b.symbol));
}

/**
 * Changes an account, starting over if something else changed it in between. `change` returns null when it isn't possible, and then
 * nothing is written. A liquidation that is due always happens first.
 */
async function update(services: Needed, user: string, change: (account: PlayAccount, quotes: Quote[]) => PlayAccount | null, timeoutMs?: number): Promise<(SeenPlay & { changed: boolean })> {
  const { store, now } = services;
  const quotes = await tradable(services, timeoutMs);
  for (let round = 0; round < ROUNDS; round++) {
    const saved = await store.get<PlayAccount>(playKey(user));
    const before = liquidateIfDue(saved ?? newPlayAccount(), quotes, now());
    const after = change(before, quotes);
    const next = after ?? before;
    const same = saved !== null ? next === saved : after === null || after === before;
    if (same || (await store.commit({ expect: [[playKey(user), saved]], set: [[playKey(user), next, KEEP_SECONDS]] }))) {
      return { account: next, facts: playFacts(next, quotes, user, now()), changed: after !== null };
    }
  }
  throw new KnownError("a play account kept changing while it was being saved");
}

/** A guest signed in: their account moves along, unless they had one already. */
export async function handOver(store: Services["store"], guest: string, user: string): Promise<void> {
  const account = await store.get<PlayAccount>(playKey(guest));
  if (account) await store.commit({ expect: [[playKey(guest), account], [playKey(user), null]], set: [[playKey(user), account, KEEP_SECONDS]], remove: [playKey(guest)] });
}

export const forgetPlay = (store: Services["store"], user: string) => store.delete(playKey(user));

export const seePlay = (services: Needed, user: string, timeoutMs?: number): Promise<SeenPlay> => update(services, user, () => null, timeoutMs);

/** Any other change to a play account, such as its bets. `change` returns null when it isn't possible. */
export const changePlay = (services: Needed, user: string, change: (account: PlayAccount) => PlayAccount | null) => update(services, user, (account) => change(account));

export type Played = { facts: AccountFacts; problem?: ActionProblem };
type PlayAction = Exclude<Action, { kind: "alert" | "cover" | "updates" }>;

/** Carries out what someone decided, at the price of this moment. */
export async function actOnPlay(services: Needed, user: string, action: PlayAction, by: TradedBy, timeoutMs?: number): Promise<Played> {
  const { now } = services;
  let problem: ActionProblem = "failed";
  const { facts, changed } = await update(services, user, (account, quotes) => {
    if (action.kind === "hold") return { ...account, holdUntil: now() + action.minutes * 60_000 };
    if (action.kind === "add") return buy(account, quotes, { ...action, by }, now());
    const held = account.positions[action.symbol];
    problem = !held ? "closed" : "failed";
    if (held && action.agreed !== undefined && !within(held.size, action.agreed)) {
      problem = "changed";
      return null;
    }
    return reduce(account, quotes, action.symbol, action.bps, by, now());
  }, timeoutMs);
  return changed ? { facts } : { facts, problem };
}

/** The same rule as the guard's: a yes covers the position that was read out, or a smaller one. */
const within = (size: number, agreed: number) => Math.sign(size) === Math.sign(agreed) && Math.abs(size) <= Math.abs(agreed) + 1e-9;

/** Moves every price for this account only. 0 goes back to the real market. */
export const pretend = (services: Needed, user: string, pct: number): Promise<SeenPlay> => update(services, user, (account) => ({ ...account, pretendPct: pct }));

export const startAgain = (services: Needed, user: string): Promise<SeenPlay> => update(services, user, newPlayAccount);

export const lotsOf = (facts: AccountFacts): number[] =>
  facts.positions.map((position) => Math.round(signedSize(position) * 10 ** (facts.markets?.find(({ symbol }) => symbol === position.symbol)?.decimals ?? 0)));
