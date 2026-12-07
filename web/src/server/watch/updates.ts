/** Calls every few hours with an update, for people who asked for them. Never at night: only danger is worth waking someone for. */

import { greetingAt } from "@/core/speak/briefing";
import { takeRoutine } from "../call/budget";
import { mayCall } from "../call/credits";
import type { Look } from "../call/look";
import { changeSettings, getLine, type Line } from "../line/lines";
import { needDesk } from "../line/session";
import { timeZoneOf } from "../phone/voice";
import type { Services } from "../services";
import { isTimeZone, localTime, place } from "./briefing";
import { noteUpdate, readUpdate } from "./memory";

const HOUR_MS = 3600_000;
const DAY_STARTS = 8 * 60;
const DAY_ENDS = 23 * 60;

const isDaytime = (minute: number) => minute >= DAY_STARTS && minute < DAY_ENDS;

/** True when it rang. The first one comes a full interval after they were switched on, and one that fell in the night comes in the morning. */
export async function ringUpdate(services: Services, user: string, line: Line, { facts }: Look): Promise<boolean> {
  const { store, now } = services;
  const { updates, paused, account } = line.settings;
  if (!updates || paused || !isTimeZone(updates.timeZone)) return false;
  const last = await readUpdate(store, user);
  if (!last) {
    await noteUpdate(store, user, { at: now(), account, usd: facts.equityUsd });
    return false;
  }
  const { minute } = localTime(now(), updates.timeZone);
  if (now() < last.at + updates.everyHours * HOUR_MS || !isDaytime(minute)) return false;
  if (!(await mayCall(services, line)) || !(await takeRoutine(store, line))) return false;
  const since = last.account === account && last.usd !== null ? { usd: last.usd, hours: Math.max(1, Math.round((now() - last.at) / HOUR_MS)) } : undefined;
  await place(services, user, line, { kind: "briefing", greeting: greetingAt(minute), since }, facts.equityUsd);
  return true;
}

/** Sets them up from a call, where nobody can tell us their time zone. False if the phone has been removed or changed since. */
export async function setUpdates(services: Services, user: string, since: number, everyHours: number | null): Promise<boolean> {
  const { store, now } = services;
  const line = await getLine(store, user);
  if (line?.since !== since) return false;
  const { briefing, timeZone = briefing?.timeZone } = line.settings;
  const updates = everyHours === null ? null : { everyHours, timeZone: timeZone ?? timeZoneOf(needDesk(services).vault.decrypt(line.phone, user) ?? "") };
  if (!(await changeSettings(store, user, since, { updates }))) return false;
  if (updates) await noteUpdate(store, user, { at: now(), account: line.settings.account, usd: null });
  return true;
}
