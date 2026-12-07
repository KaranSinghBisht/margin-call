/** One moment of a call: the account it is about, and how a reply becomes TwiML. */

import { outOfTime, type AccountFacts, type PositionScope, type TurnOutput } from "@/core";
import { listen, sayAndHangUp } from "../phone/twiml";
import { voiceIn } from "../phone/voice";
import type { PhoneDesk, Services } from "../services";
import { countsOf, look, scopesOf, type Look, type Pace } from "./look";
import { PRACTICE_SCOPE, practiceFacts } from "./practice";
import { link, newId, type Ticket } from "./tickets";

export interface Scene {
  facts: AccountFacts;
  scopes: Record<string, PositionScope>;
  counts: Record<string, string>;
  /** Null on a practice call, which has nothing to trade. */
  live: Look | null;
}

/** A trial ends the call at the tenth webhook, so the ninth must say goodbye. */
export const LAST_HOP = 9;
/** A question needs two more webhooks: the answer, and the result if the answer was a trade. */
const LAST_QUESTION_HOP = LAST_HOP - 2;
/** True when the next reply has to be the last, so nothing it asks can be answered. */
export const outOfHops = ({ hop }: Pick<Ticket, "hop">) => hop > LAST_QUESTION_HOP;

/** Leaves time for whatever follows the reading, and never more than what's left. */
const hurry = (leftMs: number): Pace => ({ phoenixMs: Math.round(Math.min(1_800, leftMs * 0.6)), guardMs: Math.round(Math.min(1_000, leftMs * 0.4)) });

/** Null when they have no Phoenix account. Throws when it can't be read in time. */
export async function see(services: Services, ticket: Pick<Ticket, "user" | "account" | "practice">, deadline: number): Promise<Scene | null> {
  if (ticket.practice) return { facts: practiceFacts(ticket.practice), scopes: { SOL: PRACTICE_SCOPE }, counts: {}, live: null };
  const live = await look(services, ticket, hurry(Math.max(100, deadline - services.now())));
  return live && { facts: live.facts, scopes: scopesOf(live), counts: countsOf(live), live };
}

/** Speaks, then waits for an answer, or hangs up when the call is over. */
export function reply(desk: PhoneDesk, now: number, ticket: Ticket, output: TurnOutput, counts: Scene["counts"]): string {
  const { callId, user, account, since, language, hop, practice } = ticket;
  const { say, state, end } = outOfHops(ticket) ? outOfTime(output) : output;
  const voice = voiceIn(language, desk.voice);
  if (end) return sayAndHangUp(say, voice);
  return listen(say, voice, link(desk, "turn", { callId, user, account, since, language, practice, hop: hop + 1, nonce: newId(), state, counts }, now), state.misses < 0);
}
