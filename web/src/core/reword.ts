/**
 * What was said in unusual words, tried again in plain ones that a model suggests. The plain words go through the same rules as
 * the caller's own, so a trade is still read back. A model can ask for something this way, but it can never say yes to it.
 */

import { takeTurn } from "./call";
import { classify, normalize, spokenKey, type Intent } from "./hear/intent";
import { numbersIn } from "./hear/numbers";
import type { TurnInput, TurnOutput } from "./types";

/** Manners and machines. Only the caller's own words count for these. */
const NOT_FOR_A_MODEL = new Set<Intent["kind"]>(["unknown", "present", "voicemail", "screener", "pause", "leave", "goodbye", "thanks", "repeat"]);

/** The turn as if the caller had said `plain`, or null when those words can't be trusted or don't help. */
export function takeReworded(input: TurnInput, plain: string): TurnOutput | null {
  const text = normalize(plain);
  if (input.state.pending || spokenKey(text) !== null || NOT_FOR_A_MODEL.has(classify(text).kind)) return null;
  // "Do that again" may repeat a number that we said.
  const said = [input.heard, input.previous].flatMap((words) => numbersIn(normalize(words ?? ""))).map(({ value }) => value);
  if (!numbersIn(text).every(({ value }) => said.includes(value))) return null;
  const turn = takeTurn({ ...input, heard: plain, digits: null });
  // A spoken trade only ever comes back as a question. Alerts are the one thing that happens at once, and they can't cost anything.
  if (turn.needsModel || (turn.action && turn.action.kind !== "alert")) return null;
  return turn;
}
