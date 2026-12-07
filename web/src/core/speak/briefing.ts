/** The daily call: where everything stands, in a few sentences. */

import { betsSummary } from "../bets/speak";
import type { AccountFacts } from "../types";
import { balance, noPositions, summary } from "./sentences";

/** "Good morning", "Good afternoon" or "Good evening", for a minute of the day. */
export function greetingAt(minuteOfDay: number): string {
  if (minuteOfDay < 12 * 60) return "Good morning";
  return minuteOfDay < 17 * 60 ? "Good afternoon" : "Good evening";
}

export function briefing(facts: AccountFacts, greeting: string): string {
  const positions = facts.positions.length > 0 ? `${balance(facts)} ${summary(facts)}` : noPositions(facts);
  const bets = facts.bets && facts.bets.length > 0 ? ` ${betsSummary(facts)}` : "";
  return `${greeting}. Here's your briefing. ${positions}${bets}`;
}
