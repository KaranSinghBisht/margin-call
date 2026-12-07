/**
 * A practice call: the real phone, with the recorded night of December 3 in place of a real account. Nothing is traded. The
 * numbers are the same ones the site shows, so both come from its replay module.
 */

import type { AccountFacts, Action, PositionScope } from "@/core";
import { ACCOUNT, CALL_AT, cutOf, factsAt, notRecorded, ONE_TRADE, pointAfter } from "@/ui/night/replay";

/** `ringing` is the moment the phone rang; the others are after the one trade a practice call can make. */
export type PracticeStage = "ringing" | "half" | "close";

export const PRACTICE_SCOPE: PositionScope = { scope: "anytime", actLinePct: ACCOUNT.actLineBps / 100 };

export function practiceFacts(stage: PracticeStage): AccountFacts {
  const cut = stage === "ringing" ? null : cutOf(stage);
  return cut && stage !== "ringing" ? factsAt(stage, cut.t, cut.mark, pointAfter(stage, cut)) : factsAt("none", CALL_AT.t, CALL_AT.mark);
}

/** Where an action leads, or what to say when the recording doesn't have it. */
export function practiceStep(stage: PracticeStage, action: Action): { stage: PracticeStage } | { refusal: string } {
  if (action.kind === "hold") return { stage };
  const refusal = stage === "ringing" ? notRecorded(action) : ONE_TRADE;
  return refusal ? { refusal } : { stage: action.bps === 10_000 ? "close" : "half" };
}
