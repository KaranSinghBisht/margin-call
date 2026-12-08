/** What one moment of a call comes to, before it's known which line says it: webhooks (`twimlOf`) or the live voice (`live/`). */

import { outOfTime, type TurnOutput } from "@/core";
import { listen, sayAndHangUp, sayThenGo } from "../phone/twiml";
import { voiceIn } from "../phone/voice";
import type { PhoneDesk } from "../services";
import { link, newId, type Ticket, type Waiting } from "./tickets";

export type Step =
  /** Speak and listen, or hang up if the output says so. `practice` is where a practice call has got to. */
  | { kind: "talk"; output: TurnOutput; counts: Record<string, string>; practice: Ticket["practice"] }
  /** A transaction is on its way: speak, then find out what became of it. */
  | { kind: "wait"; say: string; waiting: Waiting }
  /** Nothing to tell yet: speak, then do the same thing again. */
  | { kind: "again"; say: string }
  | { kind: "bye"; say: string };

/** A Twilio trial ends the call at the tenth webhook, so the ninth must say goodbye. Paid accounts keep the limit: a warning doesn't need more. */
export const LAST_HOP = 9;
/** A question needs two more webhooks: the answer, and the result if the answer was a trade. */
const LAST_QUESTION_HOP = LAST_HOP - 2;
/** True when the next reply has to be the last, so nothing it asks can be answered. */
export const outOfHops = ({ hop }: Pick<Ticket, "hop">) => hop > LAST_QUESTION_HOP;

/** Only what every ticket has, one webhook further. */
function onward({ callId, user, account, since, language, world, practice, hop }: Ticket): Ticket {
  return { callId, user, account, since, language, world, practice, hop: hop + 1 };
}

/** A step as TwiML. `again` is the address that does the same thing again. */
export function twimlOf(desk: PhoneDesk, now: number, ticket: Ticket, step: Step, again: () => string): string {
  const voice = voiceIn(ticket.language, desk.voice);
  if (step.kind === "bye") return sayAndHangUp(step.say, voice);
  if (step.kind === "again") return sayThenGo(step.say, voice, again());
  if (step.kind === "wait") return sayThenGo(step.say, voice, link(desk, "result", { ...onward(ticket), ...step.waiting }, now));
  const { say, state, end } = outOfHops(ticket) ? outOfTime(step.output) : step.output;
  if (end) return sayAndHangUp(say, voice);
  const next = link(desk, "turn", { ...onward(ticket), practice: step.practice, nonce: newId(), state, counts: step.counts }, now);
  return listen(say, voice, next, state.misses < 0);
}
