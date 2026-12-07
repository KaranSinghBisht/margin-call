/**
 * Connecting a phone takes two proofs: the wallet signs a message that names the phone number, and the phone's owner types in
 * a code that a call reads out.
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
import { connectLine, DEFAULT_SETTINGS, getLine, type Line } from "./lines";
import { checkProof, ownHost, proofFields } from "./proof";
import { needDesk, sessionCookie } from "./session";
import { viewOf } from "./view";

const HOUR = 3600;
const DAY = 24 * HOUR;
const BY_CALLER = { name: "connect:caller", max: 10, seconds: HOUR };
const BY_WALLET = { name: "connect:wallet", max: 5, seconds: DAY };
const BY_PHONE = { name: "connect:phone", max: 3, seconds: HOUR };
const BY_PHONE_DAILY = { name: "connect:phone-day", max: 6, seconds: DAY };
/** Every code costs a phone call, so there's a limit for everyone together too. */
const BY_EVERYONE = { name: "connect:all", max: 100, seconds: DAY };

const CODE_MINUTES = 10;
const CODE_DIGITS = 6;
const MAX_TRIES = 5;

interface Setup {
  wallet: string;
  /** Encrypted like the finished line. */
  phone: string;
  code: string;
}

const setupKey = (id: string) => `setup:${id}`;

const startBody = z.object({ ...proofFields, phone: z.string().max(30) });

/** Checks the wallet's signature, then rings the phone with a code. */
export async function startSetup(request: Request, services: Services): Promise<Response> {
  const { store, now, config } = services;
  const desk = needDesk(services);
  const host = ownHost(request, config);
  if (!(await within(store, BY_CALLER, callerOf(request, config.serverless)))) throw new HttpError(429, "too-many");
  const body = await readJson(request, startBody);
  const phone = toE164(body.phone);
  if (!phone) throw new HttpError(400, "bad-phone");
  await checkProof(services, body, connectMessage({ host, wallet: body.wallet, phone, signedAt: body.signedAt }));
  const index = desk.vault.index(phone);
  // Counted only after the signature, so nobody can use up someone else's tries without their wallet.
  if (!(await withinAll(store, [[BY_WALLET, body.wallet], [BY_PHONE, index], [BY_PHONE_DAILY, index]]))) throw new HttpError(429, "too-many");
  if (!(await within(store, BY_EVERYONE, "all"))) throw new HttpError(429, "too-many");

  const id = newId();
  const setup: Setup = { wallet: body.wallet, phone: desk.vault.encrypt(phone, body.wallet), code: String(randomInt(10 ** CODE_DIGITS)).padStart(CODE_DIGITS, "0") };
  await store.set(setupKey(id), setup, { ttlSeconds: CODE_MINUTES * 60 });
  const url = link(desk, "code", { setup: id, language: languageOf(phone), offered: false }, now());
  await desk.twilio.placeCall({ to: phone, url, statusCallback: link(desk, "status", { callId: id }, now()) }).catch(refused);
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
  const phone = desk.vault.decrypt(setup.phone, setup.wallet);
  if (!phone) throw new HttpError(410, "expired");
  // Connecting again keeps the line they chose, but always switches the calls back on.
  const callLinePct = (await getLine(store, setup.wallet))?.settings.callLinePct ?? DEFAULT_SETTINGS.callLinePct;
  const line: Line = {
    phone: setup.phone, phoneIndex: desk.vault.index(phone), masked: maskPhone(phone), since: now(), settings: { ...DEFAULT_SETTINGS, callLinePct },
  };
  await connectLine(store, setup.wallet, line);
  return json({ line: viewOf(setup.wallet, line, desk) }, 200, sessionCookie(services, desk, setup.wallet, line));
}
