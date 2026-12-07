/** A connected line: look at it, change it, test it, remove it. All of it needs the session cookie. */

import { z } from "zod";
import { signInMessage } from "@/core";
import { mayAsk } from "../call/budget";
import { ringBack, ringPractice } from "../call/place";
import { callerOf, HttpError, json, readJson } from "../http/http";
import { within } from "../limits";
import type { Services } from "../services";
import { changeSettings, getLine, removeLine } from "./lines";
import { checkProof, ownHost, proofFields } from "./proof";
import { clearedCookie, needDesk, needSignedIn, sessionCookie, signedIn } from "./session";
import { refused } from "./setup";
import { viewOf } from "./view";

const SIGN_INS = { name: "sign-in", max: 20, seconds: 3600 };
const RINGS = { name: "ring-me", max: 1, seconds: 45 };
const RINGS_PER_DAY = { name: "ring-me-day", max: 15, seconds: 24 * 3600 };

/** `ready` says whether this server can connect phones at all. */
export async function showLine(request: Request, services: Services): Promise<Response> {
  const session = await signedIn(request, services);
  return json({ ready: services.desk !== null, line: session && viewOf(session.wallet, session.line, session.desk) });
}

/** Signs in to a line that was connected before, for example from another browser. */
export async function signIn(request: Request, services: Services): Promise<Response> {
  const { store, config } = services;
  const desk = needDesk(services);
  const host = ownHost(request, config);
  if (!(await within(store, SIGN_INS, callerOf(request, config.serverless)))) throw new HttpError(429, "too-many");
  const body = await readJson(request, z.object(proofFields));
  await checkProof(services, body, signInMessage({ host, wallet: body.wallet, signedAt: body.signedAt }));
  const line = await getLine(store, body.wallet);
  if (!line) throw new HttpError(404, "no-line");
  return json({ line: viewOf(body.wallet, line, desk) }, 200, sessionCookie(services, desk, body.wallet, line));
}

const settingsBody = z.object({ callLinePct: z.number().min(1).max(50), paused: z.boolean() }).partial();

export async function saveSettings(request: Request, services: Services): Promise<Response> {
  ownHost(request, services.config);
  const { wallet, line, desk } = await needSignedIn(request, services);
  const change = await readJson(request, settingsBody);
  const changed = await changeSettings(services.store, wallet, line.since, change);
  if (!changed) throw new HttpError(401, "signed-out");
  return json({ line: viewOf(wallet, changed, desk) });
}

/** Deletes the number and the line at once. Notes about its last calls expire within hours. */
export async function disconnect(request: Request, services: Services): Promise<Response> {
  ownHost(request, services.config);
  const { wallet, line } = await needSignedIn(request, services);
  await removeLine(services.store, wallet, line.since);
  return json({ line: null }, 200, clearedCookie(services));
}

const ringBody = z.object({ practice: z.boolean().optional() });

/** "Ring me now": about the real account, or the recorded night for practice. */
export async function ringMe(request: Request, services: Services): Promise<Response> {
  ownHost(request, services.config);
  const { wallet, line } = await needSignedIn(request, services);
  const { practice } = await readJson(request, ringBody);
  if (!(await mayAsk(services.store, line, [RINGS, RINGS_PER_DAY]))) throw new HttpError(429, "too-many");
  await (practice ? ringPractice : ringBack)(services, wallet, line).catch(refused);
  return json({ ringing: true, phone: line.masked });
}
