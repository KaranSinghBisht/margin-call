/** The daily briefing call, at the time someone picked in their own time zone. */

import { greetingAt } from "@/core/speak/briefing";
import type { AlertRule } from "@/core";
import { takeRoutine } from "../call/budget";
import { mayCall } from "../call/credits";
import { ring } from "../call/place";
import { newId } from "../call/tickets";
import type { Line } from "../line/lines";
import type { Services } from "../services";
import { noteCall, noteUpdate } from "./memory";

/** If the watcher was down at the time, the briefing still comes within this long, and never later. */
const LATE_MINUTES = 120;
const KEEP = { ttlSeconds: 3 * 24 * 3600 };
export const briefedKey = (user: string) => `briefed:${user}`;

/** True for a name like "Asia/Kolkata" that this computer knows. */
export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** The date and the minute of the day in a time zone. */
export function localTime(now: number, timeZone: string): { date: string; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? "0";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, minute: Number(part("hour")) * 60 + Number(part("minute")) };
}

/** Also starts the wait for the next update afresh, so that nobody gets a briefing and an update in a row. */
export async function place(services: Services, user: string, line: Line, because: Extract<AlertRule, { kind: "briefing" }>, usd: number | null): Promise<void> {
  const callId = newId();
  await noteUpdate(services.store, user, { at: services.now(), account: line.settings.account, usd });
  await noteCall(services.store, user, { callId, placedAt: services.now(), symbol: "", chat: true });
  await ring(services, user, line, { callId, symbol: null, practice: null, because });
}

/** True when it rang. Each day once at most, even if the call isn't answered. */
export async function ringBriefing(services: Services, user: string, line: Line, usd: number): Promise<boolean> {
  const { store, now } = services;
  const { briefing, paused } = line.settings;
  if (!briefing || paused || !isTimeZone(briefing.timeZone)) return false;
  const { date, minute } = localTime(now(), briefing.timeZone);
  if (minute < briefing.minute || minute > briefing.minute + LATE_MINUTES) return false;
  if ((await store.get<string>(briefedKey(user))) === date) return false;
  const allowed = (await mayCall(services, line)) && (await takeRoutine(store, line));
  if (!allowed) return false;
  await store.set(briefedKey(user), date, KEEP);
  await place(services, user, line, { kind: "briefing", greeting: greetingAt(briefing.minute) }, usd);
  return true;
}

/** Picking 8 AM at 9 AM means from tomorrow on, not right now. */
export async function startTomorrowIfPast({ store, now }: Pick<Services, "store" | "now">, user: string, { minute, timeZone }: { minute: number; timeZone: string }): Promise<void> {
  const local = localTime(now(), timeZone);
  // A time that is still ahead counts today, even if another one has rung already.
  await (local.minute >= minute ? store.set(briefedKey(user), local.date, KEEP) : store.delete(briefedKey(user)));
}

/** "Brief me now", from the dashboard. */
export function briefNow(services: Services, user: string, line: Line): Promise<void> {
  const { timeZone, briefing } = line.settings;
  const zone = timeZone ?? briefing?.timeZone;
  return place(services, user, line, { kind: "briefing", greeting: zone && isTimeZone(zone) ? greetingAt(localTime(services.now(), zone).minute) : "Hello" }, null);
}
