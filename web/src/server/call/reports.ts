/** What the webhooks learned about a call, for the watcher. One key per fact, because webhooks can overlap. */

import type { CallReport, Outcome } from "@/core";
import type { Store } from "../storage/store";

const TTL = { ttlSeconds: 3 * 3600 };
const key = (callId: string, fact: string) => `call:${callId}:${fact}`;

export const reportAnswered = (store: Store, callId: string, now: number) => store.set(key(callId, "answered"), now, { ...TTL, onlyIfNew: true });
export const reportTalking = (store: Store, callId: string) => store.set(key(callId, "talking"), true, TTL);
export const reportEngaged = (store: Store, callId: string) => store.set(key(callId, "engaged"), true, TTL);
export const reportEnded = (store: Store, callId: string, now: number) => store.set(key(callId, "ended"), now, { ...TTL, onlyIfNew: true });

export const hasEnded = async (store: Store, callId: string): Promise<boolean> => (await store.get<number>(key(callId, "ended"))) !== null;

/** Adds to what is known about one account. Decisions in a call come one after another, so nothing else writes this meanwhile. */
export async function reportOutcome(store: Store, callId: string, account: number | undefined, outcome: Outcome): Promise<void> {
  if (account === undefined) return;
  const outcomes = (await store.get<CallReport["outcomes"]>(key(callId, "outcomes"))) ?? {};
  await store.set(key(callId, "outcomes"), { ...outcomes, [account]: { ...outcomes[account], ...outcome } }, TTL);
}

export async function readReport(store: Store, callId: string): Promise<CallReport> {
  const [answeredAt, talking, engaged, outcomes, endedAt] = await Promise.all([
    store.get<number>(key(callId, "answered")),
    store.get<boolean>(key(callId, "talking")),
    store.get<boolean>(key(callId, "engaged")),
    store.get<CallReport["outcomes"]>(key(callId, "outcomes")),
    store.get<number>(key(callId, "ended")),
  ]);
  return { answeredAt, talking: talking ?? false, engaged: engaged ?? false, outcomes: outcomes ?? {}, endedAt };
}
