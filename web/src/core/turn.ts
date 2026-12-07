/** The pieces that every turn of a call is made of. */

import * as say from "./speak/sentences";
import type { AccountFacts, CallState, PositionFacts, TurnOutput } from "./types";

type Change = Partial<Omit<TurnOutput, "state">> & { state?: Partial<CallState> };

/** Every reply drops a pending trade or question and resets the silence count, unless it says otherwise. */
export function reply(state: CallState, change: Change): TurnOutput {
  return { say: "", action: null, needsModel: false, end: false, ...change, state: { ...state, pending: null, wants: undefined, asks: undefined, misses: 0, ...change.state } };
}

export const held = (facts: Pick<AccountFacts, "positions">, symbol: string | null) => facts.positions.find((position) => position.symbol === symbol) ?? null;

/** The keys in a ring, an invitation otherwise. `about` is the position the answer was about. */
export function nextPrompt(state: CallState, facts: Pick<AccountFacts, "positions">, about: PositionFacts | null = null): string {
  const ringing = state.mode === "ring" ? held(facts, state.focus) : null;
  if (!ringing) return say.ANYTHING_ELSE;
  return about === ringing ? say.CHOICES : say.choicesFor(ringing);
}
