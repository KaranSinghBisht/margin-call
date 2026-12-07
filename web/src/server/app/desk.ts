/** Everything the dashboard shows, in one reading. */

import type { AccountFacts, AlertRule, PlayTrade } from "@/core";
import type { BetFacts, Cover } from "@/core/bets/types";
import { betCash } from "@/core/bets/wallet";
import type { LadderMarket } from "../bets/ladder";
import type { SoonQuote } from "@/core/bets/soon";
import { walletBets, withBets } from "../bets/read";
import { alertsKey, readAlerts } from "../alerts";
import { HttpError, json } from "../http/http";
import { within } from "../limits";
import { getLine, lineKey, type AccountKind } from "../line/lines";
import { viewOf, type LineView } from "../line/view";
import { reportError } from "../log";
import { playKey, seePlay, type SeenPlay } from "../play/play";
import { dayKey, openToday } from "../call/credits";
import { readTalk, recentLines, talkKey, type Spoken } from "../call/talk";
import type { Services } from "../services";
import { kindOf, needSession, sessionOf, type UserKind } from "../user/session";
import { preload } from "../storage/preload";
import { LAST_PASS, lastPass, readWatch, stateKey } from "../watch/memory";
import { watchLine } from "../watch/pass";

export interface AlertView {
  id: string;
  rule: AlertRule;
  account: AccountKind;
}

export interface DeskView {
  kind: UserKind;
  wallet: string | null;
  /** The play account, at this moment's prices. */
  facts: AccountFacts;
  trades: PlayTrade[];
  pretendPct: number;
  holdUntil: number;
  alerts: AlertView[];
  line: LineView | null;
  /** Warnings about this play account go to their phone. If not, the page rings: no phone, paused, or no minutes left. */
  phoneRings: boolean;
  /** Our phone line is calling them, or talking to them. */
  onThePhone: boolean;
  /** What is being said on that call, or was a moment ago. Null before they pick up. */
  talk: Spoken[] | null;
  /** When the watcher last went round all the phones, or null if it isn't running. */
  watcherAt: number | null;
  /** Play bets, open ones first, then the latest results. */
  bets: BetFacts[];
  /** Play money left for bets, apart from the margin. */
  betCashUsd: number;
  /** A bet that would cover each play position near liquidation. */
  cover: Cover[];
  /** Price markets that play money can bet on. */
  ladder: LadderMarket[];
  /** What World's traders think of the next minutes. */
  soon: SoonQuote[];
  /** World isn't available where this visitor is. */
  worldClosed: boolean;
  /** A signed-in wallet's real bets, read from Jupiter and World. Null for everyone else, or when they couldn't be read. */
  realBets: BetFacts[] | null;
}

const READS = { name: "desk", max: 120, seconds: 60 };
/** Bets come from Jupiter, which can be slow without a key. What isn't ready shows up on the next reading. */
const BETS_WAIT_MS = 2_500;
/** An open dashboard also has its own phone looked after, so that a test crash doesn't have to wait for the next round. */
const LOOKS = { name: "desk-look", max: 1, seconds: 6 };

/** GET /api/session: what this site can do, and who is using it. */
export async function showSession(request: Request, services: Services): Promise<Response> {
  const session = sessionOf(request, services);
  const kind = session && kindOf(session.user);
  return json({ ready: services.tokens !== null, phones: services.desk !== null, google: services.google?.clientId ?? null, kind, wallet: kind === "wallet" ? session!.user : null });
}

/** A call goes by the country of the number, and this page by where its visitor is. So World's odds may be heard there and not read here. */
const shown = (lines: Spoken[] | null, worldClosed: boolean): Spoken[] | null => (worldClosed ? (lines?.filter(({ text }) => !/\bWorld\b/.test(text)) ?? null) : lines);

export async function deskOf(all: Services, user: string, seen?: SeenPlay): Promise<DeskView> {
  const store = await preload(all.store, [playKey(user), alertsKey(user), lineKey(user), stateKey(user), talkKey(user), LAST_PASS, dayKey("play", all.now())]);
  const services = { ...all, store };
  const { desk } = services;
  const [{ account, facts }, alerts, line, watcherAt, watch, talk] = await Promise.all([
    seen ?? seePlay(services, user), readAlerts(store, user), getLine(store, user), lastPass(store), readWatch(store, user), readTalk(store, user),
  ]);
  const onThePhone = line !== null && watch.phase === "ringing";
  const view = line && desk && (await viewOf(store, line, desk));
  const kind = kindOf(user);
  const closed = services.config.world !== null && services.world === null;
  const [full, realBets] = await Promise.all([withBets(services, user, facts, account, BETS_WAIT_MS), kind === "wallet" ? walletBets(services, user, BETS_WAIT_MS) : undefined]);
  return {
    kind,
    wallet: kind === "wallet" ? user : null,
    facts: { ...facts, wallet: "play" },
    bets: full.bets ?? [],
    betCashUsd: betCash(account),
    cover: full.cover ?? [],
    ladder: full.odds ?? [],
    soon: full.soon ?? [],
    worldClosed: closed,
    realBets: realBets ?? null,
    trades: account.trades,
    pretendPct: account.pretendPct,
    holdUntil: account.holdUntil,
    alerts: alerts.map(({ id, rule, account: on }) => ({ id, rule, account: on })),
    line: view,
    phoneRings: view !== null && view.settings.account === "play" && !view.settings.paused && view.credit.left > 0 && (await openToday(services, "play")),
    onThePhone,
    talk: shown(recentLines(talk?.callId === (watch.phase === "ringing" ? watch.callId : talk?.callId) ? talk : null, onThePhone, services.now()), closed),
    watcherAt,
  };
}

/** GET /api/desk */
export async function showDesk(request: Request, services: Services): Promise<Response> {
  const { store, later } = services;
  const { user } = needSession(request, services);
  if (!(await within(store, READS, user))) throw new HttpError(429, "too-many");
  const view = await deskOf(services, user);
  if (view.line) later(() => lookAfter(services, user));
  return json(view);
}

async function lookAfter(services: Services, user: string): Promise<void> {
  if (!(await within(services.store, LOOKS, user))) return;
  await watchLine(services, user).catch((error: unknown) => reportError("watching a line from its dashboard", error));
}
