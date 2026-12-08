/**
 * Connecting a phone takes two proofs. The first is of the account: the wallet signs a message that names the phone number, or the
 * person has signed in with Google in the last few minutes. The second is of the phone: we ring it, and whoever answers types
 * the code that is on the screen. It's never the other way round, because some countries don't allow calls that read out codes.
 */

import { randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { connectMessage, toE164 } from "@/core";
import { CODE_ASK, CODE_GONE, CODE_MISSED, CODE_RIGHT, CODE_WRONG } from "../call/words";
import { hasEnded } from "../call/reports";
import { link, newId } from "../call/tickets";
import { onThePhone } from "../call/webhook";
import { maskPhone } from "../crypto/phones";
import { callerOf, HttpError, json, readJson } from "../http/http";
import { giveBack, takeAll, within } from "../limits";
import { reportError } from "../log";
import { minutesFor } from "../phone/rates";
import { isRefused } from "../phone/twilio";
import { askForDigits, sayAndHangUp } from "../phone/twiml";
import { languageOf, voiceIn } from "../phone/voice";
import { countEnded, countPlaced, openToday, type Counted } from "../call/credits";
import type { PhoneDesk, Services } from "../services";
import { kindOf, needSession, sessionCookie } from "../user/session";
import { connectLine, DEFAULT_SETTINGS, getLine, type Line } from "./lines";
import { checkProof, ownHost, proofFields } from "./proof";
import { needDesk } from "./session";
import { viewOf } from "./view";

const HOUR = 3600;
const DAY = 24 * HOUR;
const BY_CALLER = { name: "connect-from", max: 30, seconds: HOUR };
/** A wallet costs nothing to make, so this only slows down someone careless. The limits by phone are the ones that hold. */
const BY_USER = { name: "connect-by", max: 6, seconds: DAY };
/** Enough for someone whose phone is silenced or who mistypes the code, and few enough that nobody can pester a stranger. */
const BY_PHONE = { name: "connect-to", max: 3, seconds: HOUR };
const BY_PHONE_DAILY = { name: "connect-to-day", max: 5, seconds: DAY };
/** Every code costs a phone call, so there's a limit for everyone together too. */
const BY_EVERYONE = { name: "connect:all", max: 100, seconds: DAY };

const CODE_MINUTES = 10;
const CODE_DIGITS = 6;
const MAX_TRIES = 3;

interface Setup {
  user: string;
  /** Encrypted like the finished line. */
  phone: string;
  code: string;
  /** Set once the code was typed and the phone is connected. */
  done: boolean;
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

/** Rings the phone, and gives the page the code to show. */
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
  if (!(await openToday(services, "setup"))) throw new HttpError(429, "full-today");
  // Counted only after the proof, so nobody can use up someone else's tries.
  const tries = [[BY_USER, user], [BY_PHONE, index], [BY_PHONE_DAILY, index]] as const;
  if (!(await takeAll(store, tries))) throw new HttpError(429, "too-many-calls");
  if (!(await within(store, BY_EVERYONE, "all"))) throw new HttpError(429, "too-many");

  const id = newId();
  const setup: Setup = { user, phone: desk.vault.encrypt(phone, user), code: String(randomInt(10 ** CODE_DIGITS)).padStart(CODE_DIGITS, "0"), done: false };
  await store.set(setupKey(id), setup, { ttlSeconds: CODE_MINUTES * 60 });
  const url = link(desk, "code", { setup: id, language: languageOf(phone) }, now());
  const counted: Counted = { pool: "setup", phoneIndex: null, weight: minutesFor(phone) };
  await countPlaced(services, counted);
  await desk.twilio.placeCall({ to: phone, url, statusCallback: link(desk, "status", { callId: id, ...counted }, now()) }).catch(async (error: unknown) => {
    // Nothing rang, so it doesn't count.
    if (isRefused(error)) await Promise.all([countEnded(services, counted, 0), ...tries.map(([limit, who]) => giveBack(store, limit, who))]);
    return refused(error);
  });
  return json({ setup: id, code: setup.code, phone: maskPhone(phone), from: desk.twilio.number });
}

/** Tells the site why a phone didn't ring, as far as it can do something about it. */
export function refused(error: unknown): never {
  reportError("placing a call", error);
  throw new HttpError(502, isRefused(error) && error.unverified ? "number-not-verified" : "call-failed");
}

const isCode = (typed: string, code: string) => typed.length === code.length && timingSafeEqual(Buffer.from(typed), Buffer.from(code));

/** The call itself. The right code connects the phone, whether or not the page is still open. */
export const takeCode = (request: Request, services: Services) =>
  onThePhone("code", request, services, async ({ ticket, fields, desk }) => {
    const { store, now } = services;
    const voice = voiceIn(ticket.language, desk.voice);
    const key = setupKey(ticket.setup);
    const setup = await store.get<Setup>(key);
    if (!setup) return sayAndHangUp(CODE_GONE, voice);
    // Twilio asks again if our first answer got lost.
    if (setup.done) return sayAndHangUp(CODE_RIGHT, voice);
    const ask = (words: string) => askForDigits(words, voice, CODE_DIGITS, link(desk, "code", ticket, now()));
    const typed = fields.get("Digits");
    if (!typed) return ask(CODE_ASK);
    const tries = await store.increment(`${key}:tries`, 1, CODE_MINUTES * 60);
    if (tries <= MAX_TRIES && isCode(typed, setup.code)) {
      if (!(await connectPhone(services, desk, setup))) return sayAndHangUp(CODE_GONE, voice);
      await store.set(key, { ...setup, done: true } satisfies Setup, { ttlSeconds: CODE_MINUTES * 60 });
      return sayAndHangUp(CODE_RIGHT, voice);
    }
    if (tries < MAX_TRIES) return ask(CODE_WRONG);
    await store.delete(key);
    return sayAndHangUp(CODE_MISSED, voice);
  });

async function connectPhone({ store, now }: Services, desk: PhoneDesk, { user, phone: encrypted }: Setup): Promise<boolean> {
  const phone = desk.vault.decrypt(encrypted, user);
  if (!phone) return false;
  // Connecting again keeps what they chose, but always switches the calls back on.
  const settings = (await getLine(store, user))?.settings ?? DEFAULT_SETTINGS;
  const line: Line = { phone: encrypted, phoneIndex: desk.vault.index(phone), masked: maskPhone(phone), since: now(), settings: { ...settings, paused: false } };
  await connectLine(store, user, line);
  return true;
}

const finishBody = z.object({ setup: z.string().regex(/^[\w-]{16}$/) });

/** The page asks this until the code has been typed. Only the page that started it knows the setup's id, so it also signs that page in. */
export async function finishSetup(request: Request, services: Services): Promise<Response> {
  const { store, config } = services;
  const desk = needDesk(services);
  ownHost(request, config);
  const { setup: id } = await readJson(request, finishBody);
  const setup = await store.get<Setup>(setupKey(id));
  if (!setup) throw new HttpError(410, "expired");
  // Without this the page would go on saying that it rings, long after it stopped.
  if (!setup.done) return json({ line: null, ...((await hasEnded(store, id)) && { over: true }) });
  await store.delete(setupKey(id));
  const line = await getLine(store, setup.user);
  if (!line) throw new HttpError(410, "expired");
  return json({ line: await viewOf(store, line, desk) }, 200, sessionCookie(services, setup.user));
}
