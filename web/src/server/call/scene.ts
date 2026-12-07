/** The account that a call is about, as it is at this moment. */

import type { AccountFacts, PositionScope } from "@/core";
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

/** Leaves time for whatever follows the reading, and never more than what's left. */
const hurry = (leftMs: number): Pace => ({ phoenixMs: Math.round(Math.min(1_800, leftMs * 0.6)), guardMs: Math.round(Math.min(1_000, leftMs * 0.4)) });

/** Null when they have no Phoenix account. Throws when it can't be read in time. */
export async function see(services: Services, ticket: Pick<Ticket, "user" | "account" | "practice">, deadline: number): Promise<Scene | null> {
  if (ticket.practice) return { facts: practiceFacts(ticket.practice), scopes: { SOL: PRACTICE_SCOPE }, counts: {}, live: null };
  const live = await look(services, ticket, hurry(Math.max(100, deadline - services.now())));
  return live && { facts: live.facts, scopes: scopesOf(live), counts: countsOf(live), live };
}
