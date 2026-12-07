/** What the voice says about an account. Written to be heard: short, calm, one idea at a time. No advice, no predictions. */

import type { WhatIf } from "../maths/whatIf";
import type { AccountFacts, PositionFacts, Scope } from "../types";
import { amount, money, percent, price, trim } from "./numbers";

export const NAME = "It's Margin Call.";
/** Takes the place of our name when a call turns into a warning. */
export const BREAKING_IN = "Wait, this just changed.";
export const NO_PREDICTIONS = "I can't predict prices.";
export const PRACTICE = "This is a practice call.";
export const CHOICES = "Press 1 to cut it in half, 2 to close it, or 3 to hold.";
export const NOTHING_CHANGED = "Nothing was changed.";
export const ANYTHING_ELSE = "Anything else?";
export const BYE = "I'll keep watching. Bye.";

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "your SOL long" */
export const its = (position: PositionFacts) => `your ${position.spoken} ${position.side}`;
const Its = (position: PositionFacts) => capital(its(position));

export const upOrDown = (usd: number) => (Math.abs(usd) < 0.5 ? "about even" : `${usd > 0 ? "up" : "down"} ${money(usd)}`);

const positionCount = (facts: AccountFacts) => (facts.positions.length === 1 ? "1 position" : `${facts.positions.length} positions`);

/** "SOL, bitcoin and ether" */
function listed(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** "4.9 percent from liquidation" */
function fromLiquidation(position: PositionFacts): string {
  if (position.distancePct === null) return "not near liquidation";
  if (position.distancePct <= 0) return "at its liquidation price right now";
  return `${percent(position.distancePct)} from liquidation`;
}

// Opening

/** The keys, naming the position when the last answer was about something else. */
export const choicesFor = (position: PositionFacts) => `Press 1 to cut ${its(position)} in half, 2 to close it, or 3 to hold.`;

export function ringOpening(position: PositionFacts, scope: Scope): string {
  const warning = `${NAME} ${Its(position)} is ${fromLiquidation(position)}.`;
  if (scope === "none") return `${warning} I can't trade for you yet, so you'd need to act in Phoenix. Ask me anything.`;
  return `${warning} ${CHOICES}`;
}

/** The phone's own line can be further out than the guard's. */
export const earlyOpening = (position: PositionFacts, callLinePct: number) =>
  `${NAME} ${Its(position)} is ${fromLiquidation(position)}. I can cut it once it's within ${percent(callLinePct)}. Ask me anything.`;

const GONE = "The position I was calling about is closed.";

export function ringWithoutPosition(facts: AccountFacts): string {
  const rest = facts.positions.length ? `You still have ${positionCount(facts)} open. Ask me anything.` : "You have no open positions now. Bye.";
  return `${NAME} ${GONE} ${rest}`;
}

const NEAR_PCT = 5;

export function askOpening(facts: AccountFacts): string {
  const [nearest] = facts.positions;
  if (!nearest) return `${NAME} ${noPositions(facts)}`;
  const close = nearest.distancePct !== null && nearest.distancePct <= NEAR_PCT;
  if (facts.positions.length === 1) {
    const danger = close ? `, and it's ${fromLiquidation(nearest)}` : "";
    return `${NAME} ${Its(nearest)} is ${upOrDown(nearest.pnlUsd)}${danger}. What would you like to know?`;
  }
  const danger = close ? ` ${Its(nearest)} is ${fromLiquidation(nearest)}.` : "";
  return `${NAME} You have ${positionCount(facts)}, and you're ${upOrDown(facts.pnlUsd)} overall.${danger} What would you like to know?`;
}

/** Takes the keys and invitations out of an answer that can't be answered any more. */
export const withoutPrompts = (text: string) => text.replace(ANYTHING_ELSE, "").replace(/Press 1 to cut [^.]* or 3 to hold\./, "").trim();

/** For whoever decides whether the phone rings. Some show these words on the person's screen. `gone`: the position has closed since we dialled. */
export function putMeThrough(about: PositionFacts | "gone" | null): string {
  const reason = about === "gone" ? GONE : about ? `${Its(about)} is ${fromLiquidation(about)}.` : "You asked for this call.";
  return `${NAME} ${reason} Please put me through.`;
}

export function voicemail(position: PositionFacts | "gone" | null): string {
  if (position === "gone") return `${NAME} ${GONE}`;
  return position ? `${NAME} ${Its(position)} is ${fromLiquidation(position)}. I'll try you again.` : `${NAME} I called you back. Call me again any time.`;
}

// Answers

export function summary(facts: AccountFacts): string {
  const [nearest] = facts.positions;
  if (!nearest) return noPositions(facts);
  if (facts.positions.length === 1) return `${Its(nearest)} is ${upOrDown(nearest.pnlUsd)}, and it's ${fromLiquidation(nearest)}.`;
  const closest = nearest.distancePct === null ? "None of them is near liquidation." : `The closest to liquidation is ${its(nearest)}, ${percent(nearest.distancePct)} away.`;
  return `You're ${upOrDown(facts.pnlUsd)} across ${positionCount(facts)}. ${closest}`;
}

export const positionSummary = (position: PositionFacts) =>
  `${marketPrice(position)} ${Its(position)} is ${upOrDown(position.pnlUsd)}, and it's ${fromLiquidation(position)}.`;

export const noPositions = (facts: AccountFacts) => `You have no open positions. ${balance(facts)}`;
export const balance = (facts: AccountFacts) => `Your account is worth ${money(facts.equityUsd)}.`;

export function accountPnl(facts: AccountFacts): string {
  const biggest = [...facts.positions].sort((a, b) => Math.abs(b.pnlUsd) - Math.abs(a.pnlUsd))[0];
  return `You're ${upOrDown(facts.pnlUsd)} across ${positionCount(facts)}. The biggest is ${its(biggest)}, ${upOrDown(biggest.pnlUsd)}.`;
}

export function positionPnl(position: PositionFacts): string {
  const headline = `${Its(position)} is ${upOrDown(position.pnlUsd)}.`;
  if (position.pnlPct === null || Math.abs(position.pnlPct) < 0.05) return headline;
  const moved = position.pnlPct > 0 ? "your way" : "against you";
  return `${headline} ${capital(position.spoken)} has moved ${percent(position.pnlPct)} ${moved} since you got in at ${price(position.entryPrice)}.`;
}

export const marketPrice = (position: PositionFacts) => `${capital(position.spoken)} is at ${price(position.markPrice)}.`;

export function distance(position: PositionFacts): string {
  if (position.liquidationPrice === null || position.distancePct === null) return `Right now there's no liquidation price for ${its(position)}.`;
  if (position.distancePct <= 0) return `${Its(position)} is past its liquidation price of ${price(position.liquidationPrice)}. It can be liquidated at any moment.`;
  const where = position.side === "long" ? "below" : "above";
  return `${Its(position)} gets liquidated at ${price(position.liquidationPrice)}. That's ${percent(position.distancePct)} ${where} the price now.`;
}

export const entry = (position: PositionFacts) => `You got into ${its(position)} at ${price(position.entryPrice)}.`;
export const size = (position: PositionFacts) => `You're ${position.side} ${amount(position.size, position.spoken)}, worth ${money(position.notionalUsd)}.`;

export const stopLoss = (position: PositionFacts) =>
  position.hasStopLoss ? `Yes, ${its(position)} has a stop loss.` : `No, ${its(position)} has no stop loss.`;

export function leverage(facts: AccountFacts): string {
  const notional = facts.positions.reduce((sum, position) => sum + position.notionalUsd, 0);
  if (facts.equityUsd <= 0) return "Your account has no equity left to measure leverage against.";
  return `Your positions are worth ${trim(notional / facts.equityUsd, 1)} times your account.`;
}

export function funding(position: PositionFacts): string {
  if (position.fundingUsd === null) return `I can't see the funding on ${its(position)}.`;
  if (Math.abs(position.fundingUsd) < 0.005) return `There's been no funding on ${its(position)} so far.`;
  return `You've ${position.fundingUsd > 0 ? "earned" : "paid"} ${money(position.fundingUsd)} in funding on ${its(position)} so far.`;
}

export function positionList(facts: AccountFacts): string {
  if (facts.positions.length === 0) return noPositions(facts);
  if (facts.positions.length > 5) {
    const biggest = [...facts.positions].sort((a, b) => b.notionalUsd - a.notionalUsd).slice(0, 3);
    return `You have ${positionCount(facts)}. The biggest are ${listed(biggest.map((position) => `${position.spoken} ${position.side}`))}.`;
  }
  const names = (side: PositionFacts["side"]) => listed(facts.positions.filter((position) => position.side === side).map((position) => position.spoken));
  const sides = [names("long") && `long ${names("long")}`, names("short") && `short ${names("short")}`].filter(Boolean);
  return `You're ${sides.join(", and ")}.`;
}

export function whatIfAnswer(position: PositionFacts, result: WhatIf): string {
  if (result.liquidated && position.liquidationPrice !== null) {
    return `${Its(position)} would be liquidated before that, at ${price(position.liquidationPrice)}.`;
  }
  const change = Math.abs(result.changeUsd) < 0.5 ? "" : ` That's ${money(result.changeUsd)} ${result.changeUsd > 0 ? "better" : "worse"} than now.`;
  return `At ${price(result.price)}, ${its(position)} would be ${upOrDown(result.pnlUsd)}.${change}`;
}

export const notHeld = (name: string, facts: AccountFacts) => `You have no ${name} position. ${positionList(facts)}`;

export function noAdvice(position: PositionFacts | null): string {
  const facts = position ? ` ${Its(position)} is ${fromLiquidation(position)}.` : "";
  return `I can't tell you what to do, or where the price is going.${facts}`;
}

const ASK_FOR = "Ask me how you're doing, where you'd get liquidated, or what a price would do to you.";
export const help = (scope: Scope) => (scope === "none" ? ASK_FOR : `${ASK_FOR} You can also say cut it in half, close it, or hold.`);
export const DIDNT_CATCH = "Sorry, I don't have an answer for that. You can ask how you're doing, or where you'd get liquidated.";
/** Always the plain truth, so it's never left to a model. */
export const NOT_A_PERSON = "I'm a computer, not a person. I watch your positions and ring you when something's wrong.";
export const PAUSED = "Take your time.";
export const GO_AHEAD = "Go ahead.";

// Silence and endings

export const STILL_THERE = "Are you there?";
export const ASK_ANYTHING = "Ask me anything about your positions.";
export const HEARD_NOTHING = "I didn't hear anything, so nothing was changed. I'll keep watching.";
export const NO_TIME_TO_CONFIRM = `There's no time left to confirm that. ${NOTHING_CHANGED}`;
export const OUT_OF_TIME = "That's all the time I have on this call. Call me back any time.";
