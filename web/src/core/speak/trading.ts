/** What the voice says before, during and after a trade. It only says "nothing was changed" when that is certain. */

import type { AccountFacts, Action, PositionFacts } from "../types";
import { amount, duration, percent, price } from "./numbers";
import { balance, its, NOTHING_CHANGED } from "./sentences";

/** What a cut would do, before it happens. */
export interface CutPlan {
  position: PositionFacts;
  size: number;
  bps: number;
}

export const CONFIRM = "Press 1 or say yes to confirm.";
/** The line can hear its own voice, so with real money no word counts as a yes, and the key is one that no menu uses. */
export const CONFIRM_REAL = "This is real money, so press 9 to confirm.";
export const NEEDS_THE_KEY = "With real money I need the key. Press 9 to confirm.";
export const NOT_A_CLEAR_YES = "I need a clear yes, so nothing was changed.";
export const ONE_AT_A_TIME = "I can only do one at a time.";
export const CHANGED = "Your position has changed since I asked.";
export const ALREADY_CLOSED = "That position is already closed.";

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "That sells 28 SOL at about 66 dollars 90. Press 1 or say yes to confirm." */
export function readBack({ position, size, bps }: CutPlan): string {
  const verb = position.side === "long" ? "sells" : "buys back";
  const trade = `${verb} ${amount(size, position.spoken)} at about ${price(position.markPrice)}`;
  return bps >= 10_000 ? `That closes ${its(position)}. It ${trade}. ${CONFIRM}` : `That ${trade}. ${CONFIRM}`;
}

export const readBackHold = (minutes: number) => `That leaves it alone for ${duration(minutes)}. ${CONFIRM}`;

export function preview({ position, size, bps }: CutPlan): string {
  const trade = `That would ${position.side === "long" ? "sell" : "buy back"} ${amount(size, position.spoken)}`;
  if (bps >= 10_000) return `${trade} at about ${price(position.markPrice)}, and close the position.`;
  return `${trade} at about ${price(position.markPrice)}, and leave you with ${amount(position.size - size, position.spoken)}.`;
}

export function doing(action: Action, position: PositionFacts | null): string {
  if (action.kind === "cover") return "Okay. Buying the cover now.";
  if (action.kind !== "cut" || !position) return "Okay.";
  if (action.bps >= 10_000) return `Okay. Closing ${its(position)} now.`;
  if (action.bps === 5000) return `Okay. Cutting ${its(position)} in half now.`;
  return `Okay. Cutting ${percent(action.bps / 100)} of ${its(position)} now.`;
}

export const HOW_TO_CUT = "Say cut it in half, or close it. I'll read it back before I do anything.";
export const CANT_TRADE = "I can't trade for you yet. Switch on the guard on the Margin Call site, and I can do it from here.";
export const ONLY_SMALLER = "I can only make a position smaller. I can't open one, add to it, or move money.";
export const ONLY_NOW = "I can't set orders for later. I can only cut it while we're talking.";

export function onlyInDanger(position: PositionFacts, callLinePct: number): string {
  const now = position.distancePct === null ? "It isn't close now" : `It's ${percent(position.distancePct)} away now`;
  return `I can only cut it within ${percent(callLinePct)} of liquidation. ${now}, so nothing was changed.`;
}

export const HOLD_LIMIT = "Half an hour is the longest I can hold.";
export const holding = (minutes: number) => `I'll leave it alone for ${duration(minutes)}. If it gets much closer, I'll call again.`;
export const HOLD_FAILED = "I couldn't pause the guard, so it may still cut the position if it gets very close.";
export const HOLD_UNSURE = "I can't tell yet whether the guard is paused. Check it on the Margin Call site.";
/** "No" on the phone doesn't reach the program. Only a hold does. */
export const guardStillActs = (actLinePct: number) => `The guard will still step in at ${percent(actLinePct)}.`;
export const OFFER_HOLD = "Press 3 if you want it to hold.";

// Results

function whatIsLeft(position: PositionFacts): string {
  const room =
    position.distancePct === null || position.liquidationPrice === null
      ? "It's not near liquidation now."
      : `Liquidation is now at ${price(position.liquidationPrice)}, ${percent(position.distancePct)} away.`;
  return `You have ${amount(position.size, position.spoken)} left. ${room}`;
}

export function cutDone(before: PositionFacts, after: PositionFacts | null, facts: AccountFacts, bps: number): string {
  if (!after) return `Done. ${capital(its(before))} is closed. ${balance(facts)}`;
  const planned = before.size * (1 - bps / 10_000);
  const partly = after.size > planned + before.size * 0.02;
  return `${partly ? "Only part of it filled." : "Done."} ${whatIsLeft(after)}`;
}

/** The guard refused because it had already acted since the last prompt, for example the backstop. */
export function guardActedFirst(after: PositionFacts | null, wanted: Action["kind"]): string {
  const now = after ? whatIsLeft(after) : "The position is closed.";
  return `The guard already acted while we were talking, so ${wanted === "cut" ? "I didn't cut again" : "it isn't on hold"}. ${now}`;
}

export const CHANGED_FIRST = `The position changed just now, so the guard didn't let me cut it. ${NOTHING_CHANGED} Tell me again if you still want to.`;
export const DONE_NO_NUMBERS = "Done, the cut went through. I don't have the new numbers yet, so ask me again in a moment.";
export const UNSURE = "I sent it, but I can't see the result yet. I'll check, and call you back if it's still close.";
export const FAILED = `That didn't go through. ${NOTHING_CHANGED}`;
export const MOVED_AWAY = `The price moved back just now, so the guard didn't let me cut it. ${NOTHING_CHANGED}`;
