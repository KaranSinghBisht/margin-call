/** The ways in: a wallet's signature, Google, or just looking around as a guest. */

import { createHmac } from "node:crypto";
import { z } from "zod";
import { signInMessage } from "@/core";
import { callerOf, HttpError, json, readJson } from "../http/http";
import { within } from "../limits";
import { checkProof, ownHost, proofFields } from "../line/proof";
import { handOver } from "../play/play";
import type { Services } from "../services";
import { clearedCookie, kindOf, needTokens, newGuest, sessionCookie, sessionOf } from "./session";

const SIGN_INS = { name: "sign-in", max: 60, seconds: 3600 };

async function mayTry(request: Request, { store, config }: Services): Promise<void> {
  if (!(await within(store, SIGN_INS, callerOf(request, config.serverless)))) throw new HttpError(429, "too-many");
}

/** Signs a person in. What they did as a guest comes along, unless they have an account already. */
async function enter(request: Request, services: Services, user: string): Promise<Response> {
  const before = sessionOf(request, services);
  if (before && kindOf(before.user) === "guest") await handOver(services.store, before.user, user);
  return json({ kind: kindOf(user) }, 200, sessionCookie(services, user));
}

export async function enterAsGuest(request: Request, services: Services): Promise<Response> {
  needTokens(services);
  ownHost(request, services.config);
  const before = sessionOf(request, services);
  if (before) return json({ kind: kindOf(before.user) });
  await mayTry(request, services);
  return json({ kind: "guest" }, 200, sessionCookie(services, newGuest()));
}

export async function enterWithWallet(request: Request, services: Services): Promise<Response> {
  needTokens(services);
  const host = ownHost(request, services.config);
  await mayTry(request, services);
  const body = await readJson(request, z.object(proofFields));
  await checkProof(services, body, signInMessage({ host, wallet: body.wallet, signedAt: body.signedAt }));
  return enter(request, services, body.wallet);
}

export async function enterWithGoogle(request: Request, services: Services): Promise<Response> {
  const { google, userKey } = services;
  if (!google || !userKey) throw new HttpError(503, "not-set-up");
  ownHost(request, services.config);
  await mayTry(request, services);
  const { credential } = await readJson(request, z.object({ credential: z.string().max(4_000) }), 8_192);
  const subject = await google.subjectOf(credential);
  if (!subject) throw new HttpError(401, "bad-signature");
  return enter(request, services, `g:${createHmac("sha256", userKey).update(subject).digest("base64url")}`);
}

export async function leave(request: Request, services: Services): Promise<Response> {
  ownHost(request, services.config);
  return json({ kind: null }, 200, clearedCookie(services));
}
