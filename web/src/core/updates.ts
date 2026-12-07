/** Regular calls with an update, set up or stopped in a call. Like an alert, this needs no yes: it trades nothing. */

import { NO_ALERTS } from "./speak/orders";
import { updatesFailed, updatesSet, updatesTooFar } from "./speak/briefing";
import { nextPrompt, reply } from "./turn";
import type { AccountFacts, Action, CallState, TurnInput, TurnOutput } from "./types";

/** Closer together, they'd use up someone's minutes in an afternoon. */
export const LEAST_HOURS = 1;
export const MOST_HOURS = 12;

export function setUpdates({ state, facts }: TurnInput, asked: number | null): TurnOutput {
  if (facts.source === "replay") return reply(state, { say: `${NO_ALERTS} ${nextPrompt(state, facts)}` });
  const everyHours = asked === null ? null : Math.min(MOST_HOURS, Math.max(LEAST_HOURS, Math.round(asked)));
  const limit = asked === null || (asked >= LEAST_HOURS && asked <= MOST_HOURS) ? null : asked < LEAST_HOURS ? "often" : "rarely";
  return reply(state, { say: limit ? updatesTooFar(limit) : "Okay.", action: { kind: "updates", everyHours } });
}

/** A warning goes on where it was, with its keys. */
export const afterUpdates = (facts: Pick<AccountFacts, "positions">, { everyHours }: Extract<Action, { kind: "updates" }>, state: CallState, failed: boolean): TurnOutput =>
  reply(state, { say: `${failed ? updatesFailed : updatesSet(everyHours)} ${nextPrompt(state, facts)}` });
