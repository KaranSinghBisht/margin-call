/** The calls that come every day or every few hours: where everything stands, in a few sentences. */

import { betsSummary } from "../bets/speak";
import type { AccountFacts, AlertRule } from "../types";
import { money } from "./numbers";
import { balance, noPositions, summary } from "./sentences";

/** "Good morning", "Good afternoon" or "Good evening", for a minute of the day. */
export function greetingAt(minuteOfDay: number): string {
  if (minuteOfDay < 12 * 60) return "Good morning";
  return minuteOfDay < 17 * 60 ? "Good afternoon" : "Good evening";
}

type Asked = Extract<AlertRule, { kind: "briefing" }>;

const hoursAgo = (hours: number) => (hours === 1 ? "an hour ago" : `${hours} hours ago`);

/** Less than a dollar isn't worth a number. */
function changeSince({ equityUsd }: AccountFacts, { usd, hours }: NonNullable<Asked["since"]>): string {
  const change = equityUsd - usd;
  if (Math.abs(change) < 1) return `That's about the same as ${hoursAgo(hours)}. `;
  return `That's ${money(Math.abs(change))} ${change > 0 ? "more" : "less"} than ${hoursAgo(hours)}. `;
}

export function briefing(facts: AccountFacts, { greeting, since }: Pick<Asked, "greeting" | "since">): string {
  const change = since ? changeSince(facts, since) : "";
  const positions = facts.positions.length > 0 ? `${balance(facts)} ${change}${summary(facts)}` : `${noPositions(facts)} ${change}`.trim();
  const bets = facts.bets && facts.bets.length > 0 ? ` ${betsSummary(facts)}` : "";
  return `${greeting}. Here's your ${since ? "update" : "briefing"}. ${positions}${bets}`;
}

export const updatesTooFar = (limit: "often" | "rarely") => (limit === "often" ? "Once an hour is the most often I can do." : "Every 12 hours is the longest I can leave between them.");
export const updatesSet = (everyHours: number | null) =>
  everyHours === null ? "I've stopped the updates. I'll still call if you're in danger." : `I'll call you with an update every ${everyHours === 1 ? "hour" : `${everyHours} hours`}, but not at night. To end them, say stop the updates.`;
export const updatesFailed = "I couldn't change the updates. They're as they were.";
