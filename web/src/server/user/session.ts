/**
 * Who is using this browser: a sealed cookie with an id and nothing else. Someone who signs in with a wallet is known by its address,
 * someone who signs in with Google by a keyed hash of their Google id, and a guest by a random one. No names, no email addresses.
 */

import { randomBytes } from "node:crypto";
import { isAddress } from "@solana/kit";
import type { Sealer } from "../crypto/seal";
import { HttpError } from "../http/http";
import type { Services } from "../services";

const COOKIE = "mc_user";
const DAYS_30 = 30 * 24 * 3600;
const PURPOSE = "user";

export type UserKind = "wallet" | "google" | "guest";

export interface Session {
  user: string;
  /** When they last proved who they are. */
  provenAt: number;
}

export function kindOf(user: string): UserKind {
  if (user.startsWith("guest:")) return "guest";
  return isAddress(user) ? "wallet" : "google";
}

export const newGuest = () => `guest:${randomBytes(16).toString("base64url")}`;

export function needTokens({ tokens }: Services): Sealer {
  if (!tokens) throw new HttpError(503, "not-set-up");
  return tokens;
}

/** Plain http only happens on the computer this runs on, and some browsers refuse a secure cookie there. */
const secure = ({ development, baseUrl }: Services["config"]) => (development || baseUrl?.startsWith("http://") ? "" : "; Secure");

const cookie = (value: string, seconds: number, config: Services["config"]) =>
  `${COOKIE}=${value}; Max-Age=${seconds}; Path=/api; HttpOnly; SameSite=Strict${secure(config)}`;

export function sessionCookie(services: Services, user: string): Record<string, string> {
  const { now, config } = services;
  const session: Session = { user, provenAt: now() };
  return { "set-cookie": cookie(needTokens(services).seal(PURPOSE, session, now() + DAYS_30 * 1000), DAYS_30, config) };
}

export const clearedCookie = ({ config }: Services): Record<string, string> => ({ "set-cookie": cookie("", 0, config) });

export function sessionOf(request: Request, { tokens, now }: Services): Session | null {
  const value = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(request.headers.get("cookie") ?? "")?.[1];
  return tokens && value ? (tokens.open(PURPOSE, value, now()) as Session | null) : null;
}

export function needSession(request: Request, services: Services): Session {
  needTokens(services);
  const session = sessionOf(request, services);
  if (!session) throw new HttpError(401, "signed-out");
  return session;
}
