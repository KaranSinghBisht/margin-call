/** What the webhooks learned about a call, for the watcher. One key per fact, because webhooks can overlap. */

import type { CallReport } from "@/core";
import type { Store } from "../storage/store";

type Outcome = Pick<CallReport, "outcome" | "holdMinutes" | "account">;

const TTL = { ttlSeconds: 3 * 3600 };
const key = (callId: string, fact: string) => `call:${callId}:${fact}`;

export const reportAnswered = (store: Store, callId: string, now: number) => store.set(key(callId, "answered"), now, { ...TTL, onlyIfNew: true });
export const reportTalking = (store: Store, callId: string) => store.set(key(callId, "talking"), true, TTL);
export const reportEngaged = (store: Store, callId: string) => store.set(key(callId, "engaged"), true, TTL);
export const reportOutcome = (store: Store, callId: string, outcome: Outcome) => store.set(key(callId, "outcome"), outcome, TTL);
export const reportEnded = (store: Store, callId: string, now: number) => store.set(key(callId, "ended"), now, { ...TTL, onlyIfNew: true });

export async function readReport(store: Store, callId: string): Promise<CallReport> {
  const [answeredAt, talking, engaged, outcome, endedAt] = await Promise.all([
    store.get<number>(key(callId, "answered")),
    store.get<boolean>(key(callId, "talking")),
    store.get<boolean>(key(callId, "engaged")),
    store.get<Outcome>(key(callId, "outcome")),
    store.get<number>(key(callId, "ended")),
  ]);
  return { answeredAt, talking: talking ?? false, engaged: engaged ?? false, outcome: null, ...outcome, endedAt };
}
