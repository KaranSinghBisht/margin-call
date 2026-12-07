/** The account that a call is about, as it is at this moment. */

import type { AccountFacts, PositionScope } from "@/core";
import { withBets } from "../bets/read";
import { forPhone } from "../bets/world/countries";
import type { Services } from "../services";
import { countsOf, look, scopesOf, type Look, type Pace } from "./look";
import { PRACTICE_SCOPE, practiceFacts } from "./practice";
import type { Ticket } from "./tickets";

export interface Scene {
  facts: AccountFacts;
  scopes: Record<string, PositionScope>;
  counts: Record<string, string>;
  /** Null on a practice call, which has nothing to trade. */
  live: Look | null;
}

/** Bets and cover come from caches that the watcher warms, so a call hardly waits for them. */
const BETS_WAIT_MS = 400;

/** Leaves time for whatever follows the reading, and never more than what's left. */
const hurry = (leftMs: number): Pace => ({ phoenixMs: Math.round(Math.min(1_800, leftMs * 0.6)), guardMs: Math.round(Math.min(1_000, leftMs * 0.4)) });

/** Null when they have no Phoenix account. Throws when it can't be read in time. */
export async function see(services: Services, ticket: Pick<Ticket, "user" | "account" | "practice" | "world">, deadline: number): Promise<Scene | null> {
  if (ticket.practice) return { facts: practiceFacts(ticket.practice), scopes: { SOL: PRACTICE_SCOPE }, counts: {}, live: null };
  const seen = await look(services, ticket, hurry(Math.max(100, deadline - services.now())));
  if (!seen) return null;
  // Bets and cover are extras: what isn't ready by now waits for the next turn.
  const facts = await withBets(forPhone(services, ticket.world ?? false), ticket.user, seen.facts, seen.play, BETS_WAIT_MS);
  const live = { ...seen, facts };
  return { facts, scopes: scopesOf(live), counts: countsOf(live), live };
}
