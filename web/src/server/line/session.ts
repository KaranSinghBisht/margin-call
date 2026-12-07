/** A sealed cookie that lets a browser manage one line without signing again. */

import { HttpError } from "../http/http";
import type { PhoneDesk, Services } from "../services";
import { getLine, type Line } from "./lines";

const COOKIE = "mc_line";
const DAYS_30 = 30 * 24 * 3600;

interface Session {
  wallet: string;
  since: number;
}

export interface SignedIn {
  wallet: string;
  line: Line;
  desk: PhoneDesk;
}

export function needDesk({ desk }: Services): PhoneDesk {
  if (!desk) throw new HttpError(503, "not-set-up");
  return desk;
}

const cookie = (value: string, seconds: number, { development }: Services["config"]) =>
  `${COOKIE}=${value}; Max-Age=${seconds}; Path=/api; HttpOnly; SameSite=Strict${development ? "" : "; Secure"}`;

export function sessionCookie({ now, config }: Services, desk: PhoneDesk, wallet: string, { since }: Line): Record<string, string> {
  const session: Session = { wallet, since };
  return { "set-cookie": cookie(desk.tokens.seal("session", session, now() + DAYS_30 * 1000), DAYS_30, config) };
}

export const clearedCookie = ({ config }: Services): Record<string, string> => ({ "set-cookie": cookie("", 0, config) });

/** The line this browser may manage, or null. */
export async function signedIn(request: Request, services: Services): Promise<SignedIn | null> {
  const { desk, store, now } = services;
  const value = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(request.headers.get("cookie") ?? "")?.[1];
  if (!desk || !value) return null;
  const session = desk.tokens.open("session", value, now()) as Session | null;
  const line = session && (await getLine(store, session.wallet));
  return line && line.since === session.since ? { wallet: session.wallet, line, desk } : null;
}

export async function needSignedIn(request: Request, services: Services): Promise<SignedIn> {
  needDesk(services);
  const session = await signedIn(request, services);
  if (!session) throw new HttpError(401, "signed-out");
  return session;
}
