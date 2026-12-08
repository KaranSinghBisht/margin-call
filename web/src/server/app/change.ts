/** What someone can change from the dashboard, or from a call in the browser. All of it is play money. */

import { z } from "zod";
import { MAX_HOLD_MINUTES, PLAY_ACT_LINE_PCT, type ActionProblem } from "@/core";
import { addAlert, forgetAlerts, readAlerts, removeAlert } from "../alerts";
import { HttpError, json, readJson } from "../http/http";
import { within } from "../limits";
import { getLine, removeLine } from "../line/lines";
import { ownHost } from "../line/proof";
import { forgetBetNotes } from "../bets/watch";
import { actOnPlay, forgetPlay, pretend, seePlay, startAgain } from "../play/play";
import { talkKey } from "../call/talk";
import { briefedKey } from "../watch/briefing";
import { clearWatch, readWatch } from "../watch/memory";
import type { Services } from "../services";
import { clearedCookie, needSession } from "../user/session";
import { deskOf } from "./desk";

const CHANGES = { name: "desk-change", max: 120, seconds: 60 };

/** The person behind a request from our own site, within their limit. */
export async function userOf(request: Request, services: Services): Promise<string> {
  ownHost(request, services.config);
  const { user } = needSession(request, services);
  if (!(await within(services.store, CHANGES, user))) throw new HttpError(429, "too-many");
  return user;
}

export const show = async (services: Services, user: string, problem?: ActionProblem) => json({ desk: await deskOf(services, user), ...(problem && { problem }) });

const symbol = z.string().regex(/^[A-Za-z0-9]{1,20}$/);
const size = z.number().positive().max(1e12);
const action = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), symbol, side: z.enum(["long", "short"]), size, price: z.number().positive() }),
  z.object({ kind: z.literal("cut"), symbol, bps: z.number().int().min(1).max(10_000), agreed: z.number().optional() }),
  z.object({ kind: z.literal("hold"), minutes: z.number().int().min(1).max(MAX_HOLD_MINUTES) }),
]);
const tradeBody = z.object({ by: z.enum(["site", "call"]), action });

export async function trade(request: Request, services: Services): Promise<Response> {
  const user = await userOf(request, services);
  const { by, action: asked } = await readJson(request, tradeBody);
  const { problem } = await actOnPlay(services, user, asked, by);
  return show(services, user, problem);
}

/** The page rings by itself when there is no phone, so it also says when nobody answered. Whether a cut is due is checked here. */
export async function backstop(request: Request, services: Services): Promise<Response> {
  const user = await userOf(request, services);
  const { account, facts } = await seePlay(services, user);
  const [nearest] = facts.positions;
  const due = nearest && nearest.distancePct !== null && nearest.distancePct <= PLAY_ACT_LINE_PCT && services.now() >= account.holdUntil;
  const { problem } = due ? await actOnPlay(services, user, { kind: "cut", symbol: nearest.symbol, bps: 5_000 }, "guard") : { problem: "failed" as const };
  return show(services, user, problem);
}

/** Moves all prices by this much for one account, to see what happens. */
export async function movePrices(request: Request, services: Services): Promise<Response> {
  const user = await userOf(request, services);
  const { pct } = await readJson(request, z.object({ pct: z.number().min(-60).max(60) }));
  await pretend(services, user, pct);
  return show(services, user);
}

/** A new account knows nothing of the old one's calls, or its first crash wouldn't ring. A call that's under way stays as it is. */
async function forgetWarnings({ store }: Services, user: string): Promise<void> {
  const [line, watch] = await Promise.all([getLine(store, user), readWatch(store, user)]);
  if (line?.settings.account === "play" && watch.phase !== "ringing") await clearWatch(store, user);
}

export async function reset(request: Request, services: Services): Promise<Response> {
  const user = await userOf(request, services);
  await startAgain(services, user);
  await forgetWarnings(services, user);
  for (const { id, account } of await readAlerts(services.store, user)) if (account === "play") await removeAlert(services.store, user, id);
  return show(services, user);
}

const above = z.boolean();
const at = z.number().positive().max(1e12);
const rule = z.discriminatedUnion("kind", [z.object({ kind: z.literal("price"), symbol, above, at }), z.object({ kind: z.literal("equity"), above, at, said: z.enum(["doubled", "half"]).optional() })]);
const NEWS = { doubled: "Your account has doubled.", half: "Your account has lost half." };

/** The words of an alert are ours, never the request's, because a phone will read them out. */
export async function newAlert(request: Request, services: Services): Promise<Response> {
  const user = await userOf(request, services);
  const asked = await readJson(request, rule);
  const { facts } = await seePlay(services, user);
  if (asked.kind === "price") {
    const quote = facts.markets?.find((market) => market.symbol === asked.symbol);
    if (!quote) throw new HttpError(400, "bad-request");
    await save(services, user, { ...asked, spoken: quote.spoken });
  } else {
    const said = asked.said ? NEWS[asked.said] : `Your account is ${asked.above ? "up" : "down"} to $${Math.round(asked.at).toLocaleString("en-US")}.`;
    await save(services, user, { ...asked, said });
  }
  return show(services, user);
}

async function save({ store }: Services, user: string, asked: Parameters<typeof addAlert>[3]): Promise<void> {
  if (!(await addAlert(store, user, "play", asked))) throw new HttpError(409, "too-many-alerts");
}

export async function dropAlert(request: Request, services: Services): Promise<Response> {
  const user = await userOf(request, services);
  const { id } = await readJson(request, z.object({ id: z.string().max(40) }));
  await removeAlert(services.store, user, id);
  return show(services, user);
}

/** Deletes everything we have about a person: phone, play account, alerts. */
export async function forgetMe(request: Request, services: Services): Promise<Response> {
  const { store } = services;
  const user = await userOf(request, services);
  const line = await getLine(store, user);
  if (line) await removeLine(store, user, line.since);
  await Promise.all([forgetPlay(store, user), forgetAlerts(store, user), forgetBetNotes(store, user), store.delete(briefedKey(user), talkKey(user))]);
  return json({ forgotten: true }, 200, clearedCookie(services));
}
