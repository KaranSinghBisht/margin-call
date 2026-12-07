/**
 * Connecting a phone takes two proofs. The first is of the account: the wallet signs a message that names the phone number, or the
 * person has signed in with Google in the last few minutes. The second is of the phone: its owner types in a code that a call reads out.
 */

import { randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { connectMessage, toE164 } from "@/core";
import { CODE_GONE, CODE_OFFER, readCode } from "../call/words";
import { link, newId } from "../call/tickets";
import { onThePhone } from "../call/webhook";
import { maskPhone } from "../crypto/phones";
import { callerOf, HttpError, json, readJson } from "../http/http";
import { within, withinAll } from "../limits";
import { reportError } from "../log";
import { CallRefused } from "../phone/twilio";
import { sayAndHangUp, waitForKey } from "../phone/twiml";
import { languageOf, voiceIn } from "../phone/voice";
import type { Services } from "../services";
import { kindOf, needSession, sessionCookie } from "../user/session";
import { connectLine, DEFAULT_SETTINGS, getLine, type Line } from "./lines";
import { checkProof, ownHost, proofFields } from "./proof";
import { needDesk } from "./session";
import { viewOf } from "./view";

const HOUR = 3600;
const DAY = 24 * HOUR;
const BY_CALLER = { name: "connect:caller", max: 10, seconds: HOUR };
const BY_USER = { name: "connect:user", max: 5, seconds: DAY };
const BY_PHONE = { name: "connect:phone", max: 3, seconds: HOUR };
const BY_PHONE_DAILY = { name: "connect:phone-day", max: 6, seconds: DAY };
/** Every code costs a phone call, so there's a limit for everyone together too. */
const BY_EVERYONE = { name: "connect:all", max: 100, seconds: DAY };

const CODE_MINUTES = 10;
const CODE_DIGITS = 6;
const MAX_TRIES = 5;

interface Setup {
  user: string;
  /** Encrypted like the finished line. */
  phone: string;
  code: string;
}

const setupKey = (id: string) => `setup:${id}`;

const number = z.string().max(30);
const startBody = z.union([z.object({ ...proofFields, phone: number }), z.object({ phone: number }).strict()]);
/** A stolen session alone must not be enough to point the calls at another phone. */
const FRESH_MS = 10 * 60_000;

/** Whose phone this will be. Throws unless they have just proved it. */
async function ownerOf(request: Request, services: Services, host: string, body: z.output<typeof startBody>, phone: string): Promise<string> {
  if ("wallet" in body) {
    await checkProof(services, body, connectMessage({ host, wallet: body.wallet, phone, signedAt: body.signedAt }));
    return body.wallet;
  }
  const { user, provenAt } = needSession(request, services);
  if (kindOf(user) !== "google") throw new HttpError(403, "not-signed-in");
  if (services.now() - provenAt > FRESH_MS) throw new HttpError(401, "sign-in-again");
  return user;
}

/** Rings the phone with a code. */
export async function startSetup(request: Request, services: Services): Promise<Response> {
  const { store, now, config } = services;
  const desk = needDesk(services);
  const host = ownHost(request, config);
  if (!(await within(store, BY_CALLER, callerOf(request, config.serverless)))) throw new HttpError(429, "too-many");
  const body = await readJson(request, startBody);
  const phone = toE164(body.phone);
  if (!phone) throw new HttpError(400, "bad-phone");
  const user = await ownerOf(request, services, host, body, phone);
  const index = desk.vault.index(phone);
  // Counted only after the proof, so nobody can use up someone else's tries.
  if (!(await withinAll(store, [[BY_USER, user], [BY_PHONE, index], [BY_PHONE_DAILY, index]]))) throw new HttpError(429, "too-many");
  if (!(await within(store, BY_EVERYONE, "all"))) throw new HttpError(429, "too-many");

  const id = newId();
  const setup: Setup = { user, phone: desk.vault.encrypt(phone, user), code: String(randomInt(10 ** CODE_DIGITS)).padStart(CODE_DIGITS, "0") };
  await store.set(setupKey(id), setup, { ttlSeconds: CODE_MINUTES * 60 });
  const url = link(desk, "code", { setup: id, language: languageOf(phone), offered: false }, now());
  await desk.twilio.placeCall({ to: phone, url, statusCallback: link(desk, "status", { callId: id, phoneIndex: null }, now()) }).catch(refused);
  return json({ setup: id, phone: maskPhone(phone), expiresAt: now() + CODE_MINUTES * 60_000 });
}

/** Tells the site why a phone didn't ring, as far as it can do something about it. */
export function refused(error: unknown): never {
  reportError("placing a call", error);
  throw new HttpError(502, error instanceof CallRefused && error.unverified ? "number-not-verified" : "call-failed");
}

/** The call with the code. It waits for a key first, so a voicemail never records the code. */
export const readOutCode = (request: Request, services: Services) =>
  onThePhone("code", request, services, async ({ ticket, desk }) => {
    const voice = voiceIn(ticket.language, desk.voice);
    const setup = await services.store.get<Setup>(setupKey(ticket.setup));
    if (!setup) return sayAndHangUp(CODE_GONE, voice);
    if (ticket.offered) return sayAndHangUp(readCode(setup.code), voice);
    return waitForKey(CODE_OFFER, voice, link(desk, "code", { ...ticket, offered: true }, services.now()));
  });

const confirmBody = z.object({ setup: z.string().regex(/^[\w-]{16}$/), code: z.string().regex(/^\d{6}$/) });

/** Checks the code and connects the phone. */
export async function confirmSetup(request: Request, services: Services): Promise<Response> {
  const { store, now, config } = services;
  const desk = needDesk(services);
  ownHost(request, config);
  const { setup: id, code } = await readJson(request, confirmBody);
  const setup = await store.get<Setup>(setupKey(id));
  const tries = setup ? await store.increment(`${setupKey(id)}:tries`, 1, CODE_MINUTES * 60) : 0;
  if (!setup || tries > MAX_TRIES) throw new HttpError(410, "expired");
  if (!timingSafeEqual(Buffer.from(code), Buffer.from(setup.code))) return json({ error: "wrong-code", triesLeft: MAX_TRIES - tries }, 400);
  await store.delete(setupKey(id));
  const phone = desk.vault.decrypt(setup.phone, setup.user);
  if (!phone) throw new HttpError(410, "expired");
  // Connecting again keeps what they chose, but always switches the calls back on.
  const settings = (await getLine(store, setup.user))?.settings ?? DEFAULT_SETTINGS;
  const line: Line = {
    phone: setup.phone, phoneIndex: desk.vault.index(phone), masked: maskPhone(phone), since: now(), settings: { ...settings, paused: false },
  };
  await connectLine(store, setup.user, line);
  return json({ line: await viewOf(store, line, desk) }, 200, sessionCookie(services, setup.user));
}
