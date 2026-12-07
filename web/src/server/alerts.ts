/** "Call me when SOL hits 70." Each alert rings once, with two more tries if nobody picks up. */

import { alertDue, type AccountFacts, type AlertRule } from "@/core";
import { readReport } from "./call/reports";
import { newId } from "./call/tickets";
import type { AccountKind } from "./line/lines";
import { KnownError } from "./log";
import type { Store } from "./storage/store";

export interface Alert {
  id: string;
  rule: AlertRule;
  /** The account it was set on. */
  account: AccountKind;
  /** How often it has rung, and the last call. 0 until it comes true. */
  tries: number;
  callId: string | null;
  rungAt: number;
}

const MOST = 8;
const MAX_TRIES = 3;
const AGAIN_AFTER_MS = 90_000;
const KEEP_SECONDS = 90 * 24 * 3600;
const ROUNDS = 8;
export const alertsKey = (user: string) => `alerts:${user}`;

export const readAlerts = async (store: Store, user: string): Promise<Alert[]> => (await store.get<Alert[]>(alertsKey(user))) ?? [];

export const forgetAlerts = (store: Store, user: string) => store.delete(alertsKey(user));

async function change(store: Store, user: string, edit: (alerts: Alert[]) => Alert[] | null): Promise<boolean> {
  for (let round = 0; round < ROUNDS; round++) {
    const saved = await store.get<Alert[]>(alertsKey(user));
    const next = edit(saved ?? []);
    if (!next) return false;
    if (await store.commit({ expect: [[alertsKey(user), saved]], set: [[alertsKey(user), next, KEEP_SECONDS]] })) return true;
  }
  throw new KnownError("alerts kept changing while they were being saved");
}

/** False when there are too many already. The same alert twice is one alert. */
export const addAlert = (store: Store, user: string, account: AccountKind, rule: AlertRule): Promise<boolean> =>
  change(store, user, (alerts) => {
    const others = alerts.filter((alert) => JSON.stringify([alert.account, alert.rule]) !== JSON.stringify([account, rule]));
    return others.length >= MOST ? null : [...others, { id: newId(), rule, account, tries: 0, callId: null, rungAt: 0 }];
  });

export const removeAlert = (store: Store, user: string, id: string): Promise<boolean> => change(store, user, (alerts) => alerts.filter((alert) => alert.id !== id));

/** The next alert to ring about, or null. Forgets the ones that were answered or have rung often enough. */
export async function nextAlert(store: Store, user: string, account: AccountKind, facts: AccountFacts, now: number): Promise<Alert | null> {
  for (const alert of await readAlerts(store, user)) {
    if (alert.account !== account) continue;
    if (!alert.callId) {
      if (alertDue(alert.rule, facts)) return alert;
      continue;
    }
    const { engaged, endedAt } = await readReport(store, alert.callId);
    const over = endedAt !== null || now - alert.rungAt > 10 * AGAIN_AFTER_MS;
    // A voicemail greeting isn't an answer.
    if (engaged || (over && alert.tries >= MAX_TRIES)) await removeAlert(store, user, alert.id);
    else if (over && now - alert.rungAt >= AGAIN_AFTER_MS) return alert;
  }
  return null;
}

/** Written before dialling. False if someone removed it, or another pass was faster. */
export async function markRung(store: Store, user: string, alert: Alert, callId: string, now: number): Promise<boolean> {
  let mine = false;
  await change(store, user, (alerts) => {
    mine = alerts.some(({ id, tries }) => id === alert.id && tries === alert.tries);
    return mine ? alerts.map((one) => (one.id === alert.id ? { ...one, tries: one.tries + 1, callId, rungAt: now } : one)) : null;
  });
  return mine;
}
