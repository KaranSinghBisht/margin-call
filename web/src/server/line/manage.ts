/** A connected phone: change its settings, ring it, remove it. */

import { z } from "zod";
import { mayAsk } from "../call/budget";
import { openToday, secondsLeft } from "../call/credits";
import { ringBack, ringPractice } from "../call/place";
import { briefNow, isTimeZone, startTomorrowIfPast } from "../watch/briefing";
import { calmKey, clearWatch, noteUpdate } from "../watch/memory";
import { LEAST_HOURS, MOST_HOURS } from "@/core/updates";
import { forgetBetNotes } from "../bets/watch";
import { HttpError, json, readJson } from "../http/http";
import type { Services } from "../services";
import { kindOf } from "../user/session";
import { changeSettings, removeLine } from "./lines";
import { ownHost } from "./proof";
import { needLine } from "./session";
import { refused } from "./setup";
import { viewOf } from "./view";

const RINGS = { name: "ring-me", max: 1, seconds: 45 };
const RINGS_PER_DAY = { name: "ring-me-day", max: 15, seconds: 24 * 3600 };

const timeZone = z.string().min(1).max(64).refine(isTimeZone);
const briefing = z.object({ minute: z.number().int().min(0).max(24 * 60 - 1), timeZone }).nullable();
const updates = z.object({ everyHours: z.number().int().min(LEAST_HOURS).max(MOST_HOURS), timeZone }).nullable();
const settingsBody = z.object({ account: z.enum(["play", "phoenix"]), callLinePct: z.number().min(1).max(50), paused: z.boolean(), briefing, updates, timeZone }).partial();

export async function saveSettings(request: Request, services: Services): Promise<Response> {
  ownHost(request, services.config);
  const { user, line, desk } = await needLine(request, services);
  const change = await readJson(request, settingsBody);
  if (change.account === "phoenix" && kindOf(user) !== "wallet") throw new HttpError(400, "no-account");
  const changed = await changeSettings(services.store, user, line.since, change);
  if (!changed) throw new HttpError(404, "no-line");
  // A new line can be much nearer than the old one.
  await services.store.delete(calmKey(user));
  // What was said about the old account doesn't hold for the new one: the watcher numbers both from 0, and a hold would keep it quiet.
  if (changed.settings.account !== line.settings.account) await Promise.all([clearWatch(services.store, user), forgetBetNotes(services.store, user)]);
  if (change.updates) await noteUpdate(services.store, user, { at: services.now(), account: changed.settings.account, usd: null });
  if (change.briefing) await startTomorrowIfPast(services, user, change.briefing);
  return json({ line: await viewOf(services.store, changed, desk) });
}

/** Deletes the number and the line at once. Notes about its last calls expire within hours. */
export async function disconnect(request: Request, services: Services): Promise<Response> {
  ownHost(request, services.config);
  const { user, line } = await needLine(request, services);
  await removeLine(services.store, user, line.since);
  return json({ line: null });
}

const ringBody = z.object({ practice: z.boolean().optional(), briefing: z.boolean().optional() });

/** "Ring me now": about their account, or the recorded night for practice. */
export async function ringMe(request: Request, services: Services): Promise<Response> {
  ownHost(request, services.config);
  const { user, line } = await needLine(request, services);
  const { practice, briefing: brief } = await readJson(request, ringBody);
  if ((await secondsLeft(services.store, line)) === 0) throw new HttpError(402, "no-minutes");
  if (!(await openToday(services, "play"))) throw new HttpError(429, "full-today");
  if (!(await mayAsk(services.store, line, [RINGS, RINGS_PER_DAY]))) throw new HttpError(429, "too-many");
  await (practice ? ringPractice : brief ? briefNow : ringBack)(services, user, line).catch(refused);
  return json({ ringing: true, phone: line.masked });
}
