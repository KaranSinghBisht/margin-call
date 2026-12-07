/** One look at every connected line: ring, ring again, or let the backstop act. Meant to run every 15 seconds or so. */

import { PLAY_ACT_LINE_PCT, joinCall, noCallsLeft, notPlaced, stepWatch, type WatchInput, type WatchState } from "@/core";
import type { Guard } from "@/core/guard";
import { alertsKey, markRung, nextAlert } from "../alerts";
import { neverRang, takeWarning } from "../call/budget";
import { mayCall, mayWarn } from "../call/credits";
import { dangersIn, distancesIn, guardOf, look, PATIENT, type Look, scopesOf } from "../call/look";
import { ring } from "../call/place";
import { readReport } from "../call/reports";
import { newId } from "../call/tickets";
import { confirmation } from "../guard/confirmation";
import { warmCover } from "../bets/cover";
import { forPhone, openTo } from "../bets/world/countries";
import { betNotesKey, ringAboutBets } from "../bets/watch";
import { briefedKey, ringBriefing } from "./briefing";
import { ringUpdate } from "./updates";
import { allUsers, getLine, lineKey, type Line } from "../line/lines";
import { KnownError, reportError } from "../log";
import { isRefused } from "../phone/twilio";
import type { Services } from "../services";
import { actOnPlay, playKey } from "../play/play";
import { preload } from "../storage/preload";
import type { Store } from "../storage/store";
import { calmKey, noteCalm, noteCall, notePass, readWatch, saveWatch, stateKey, takeNote, updateKey } from "./memory";

export interface PassSummary {
  lines: number;
  rang: number;
  backstops: number;
  failed: number;
}

type Did = "rang" | "backstops" | null;

const AT_ONCE = 5;
/** Longer than one line can take, so two passes never work on the same one. */
const LOCK_SECONDS = 60;
/** The guard's own rule between an action and the next backstop. */
const COOLDOWN_SLOTS = BigInt(25);
/** How long to wait for the network to confirm a backstop before ringing instead. */
const CONFIRM_MS = 8_000;

/** In a new order each time, so that a pass which runs out of time doesn't always skip the same lines. */
const shuffled = (users: string[]) => users.map((user) => ({ user, at: Math.random() })).sort((a, b) => a.at - b.at).map(({ user }) => user);

/** Phones that are about real money which could get into danger soon, found with one command. */
async function withRealMoney(store: Store, users: string[]): Promise<string[]> {
  if (users.length === 0) return [];
  const found = await store.getMany([...users.map(lineKey), ...users.map(calmKey)]);
  return users.filter((_, index) => (found[index] as Line | null)?.settings.account === "phoenix" && found[users.length + index] === null);
}

/** Further than this many times its line, a position has a long way to go. */
const CALM_LINES = 3;
const isCalm = (seen: Look, line: Line): boolean =>
  seen.facts.positions.every(({ symbol, distancePct }) => distancePct === null || distancePct > CALM_LINES * Math.max(line.settings.callLinePct, scopesOf(seen)[symbol]?.callLinePct ?? 0));

/** Looks at every line, or only at real money that's near its line: storage is charged by the command, and the rest can wait a minute. */
export async function watchPass(services: Services, onlyReal = false): Promise<PassSummary> {
  const everyone = await allUsers(services.store);
  const users = shuffled(onlyReal ? await withRealMoney(services.store, everyone) : everyone);
  const summary: PassSummary = { lines: everyone.length, rang: 0, backstops: 0, failed: 0 };
  const work = async () => {
    for (let user = users.pop(); user; user = users.pop()) {
      try {
        const did = await watchLine(services, user);
        if (did) summary[did]++;
      } catch (error) {
        summary.failed++;
        reportError("watching a line", error);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  if (!onlyReal) await notePass(services.store, services.now());
  return summary;
}

/** One look at one person's line. Does nothing if another pass is on it already. */
export async function watchLine(services: Services, user: string): Promise<Did> {
  const { store } = services;
  const lock = `watching:${user}`;
  const mine = newId();
  if (!(await store.set(lock, mine, { onlyIfNew: true, ttlSeconds: LOCK_SECONDS }))) return null;
  try {
    // Not the note about another call: it's read last, so that one placed meanwhile still counts.
    const read = await preload(store, [lineKey(user), playKey(user), stateKey(user), alertsKey(user), betNotesKey(user), briefedKey(user), updateKey(user)]);
    const line = await getLine(read, user);
    if (!line) return null;
    const phone = services.desk?.vault.decrypt(line.phone, user) ?? "";
    return await step({ ...forPhone(services, openTo(phone)), store: read }, user, line);
  } finally {
    // If this pass took too long, the lock may belong to the next one by now.
    await store.commit({ expect: [[lock, mine]], remove: [lock] });
  }
}

async function step(services: Services, user: string, line: Line): Promise<Did> {
  const { store } = services;
  const { account } = line.settings;
  const seen = await lookAt(services, user, account);
  const { state, saved } = await stateOf(services, user);
  // A call may be next. Its cover should be ready by then.
  if (seen) warmCover(services.jupiter, seen.facts);
  const input = { ...(await readings(services, line, seen, state)), state, backstop: seen && dueBackstop(seen) };
  let next = stepWatch(input);
  if (next.decision.kind === "backstop" && seen) {
    if (await backstop(services, user, seen, next.decision.symbol)) {
      await saveWatch(store, user, next.state);
      return "backstops";
    }
    // Nothing was cut, so the person may be the only one who can act. Whatever stopped it may also have ended the danger: look again.
    const now = await lookAt(services, user, account).catch((error: unknown) => {
      reportError("looking again after a refused backstop", error);
      return seen;
    });
    next = stepWatch({ ...(await readings(services, line, now, state)), state, backstop: null });
  }
  if (next.decision.kind !== "ring" || next.state.phase !== "ringing") {
    // Most rounds change nothing.
    if (JSON.stringify(next.state) !== JSON.stringify(saved)) await saveWatch(store, user, next.state);
    // Between two tries of a warning, nothing else may take the line.
    if (next.state.phase !== "quiet" || !seen) return null;
    if (account === "phoenix" && isCalm(seen, line)) await noteCalm(store, user);
    const rang = (await ringAlert(services, user, line, seen)) || (await ringBriefing(services, user, line, seen.facts.equityUsd)) || (await ringUpdate(services, user, line, seen)) || (await ringAboutBets(services, user, line, seen));
    return rang ? "rang" : null;
  }
  await warn(services, user, line, next.state, next.decision.urgent);
  return "rang";
}

async function warn(services: Services, user: string, line: Line, state: Extract<WatchState, { phase: "ringing" }>, urgent: boolean): Promise<void> {
  const { store, now } = services;
  const taken = (await mayWarn(services, line, urgent)) ? await takeWarning(store, line, urgent) : null;
  if (!taken) {
    await saveWatch(store, user, noCallsLeft(state, now()));
    throw new KnownError("this phone has no calls left for now");
  }
  const callId = newId();
  // Saved before dialling: if this process dies now, the worst case is one call that counts as missed.
  await saveWatch(store, user, { ...state, callId });
  try {
    await ring(services, user, line, { callId, symbol: state.symbol, practice: null });
  } catch (error) {
    if (isRefused(error)) {
      await saveWatch(store, user, notPlaced(state, now()));
      await neverRang(store, line, taken);
    }
    throw error;
  }
}

/** Rings about an alert that has come true. */
async function ringAlert(services: Services, user: string, line: Line, seen: Look): Promise<boolean> {
  const { store, now } = services;
  const { account, paused } = line.settings;
  // A real account only knows the prices of what it holds, and an alert can be about a position that has been closed since.
  const markets = seen.facts.markets ?? (await services.phoenix.quotes().catch(() => undefined));
  const alert = paused ? null : await nextAlert(store, user, account, { ...seen.facts, markets }, now());
  if (!alert || !(await mayCall(services, line)) || !(await takeWarning(store, line, false))) return false;
  const callId = newId();
  if (!(await markRung(store, user, alert, callId, now()))) return false;
  await noteCall(store, user, { callId, placedAt: now(), symbol: "", chat: true });
  await ring(services, user, line, { callId, symbol: null, practice: null, because: alert.rule });
  return true;
}

/** Phoenix alone is enough to see the danger and ring. */
const lookAt = (services: Services, user: string, account: Line["settings"]["account"]) =>
  look(services, { user, account }, PATIENT, (error) => {
    reportError("reading a guard", error);
    return null;
  });

/** The state with any note about another call in it, and the state as it's stored. */
async function stateOf({ store }: Services, user: string): Promise<{ state: WatchState; saved: WatchState }> {
  const note = await takeNote(store, user);
  const saved = await readWatch(store, user);
  return { state: note ? joinCall(saved, note) : saved, saved };
}

/** Everything that can change during a pass. */
async function readings({ store, now }: Services, line: Line, seen: Look | null, state: WatchState): Promise<Omit<WatchInput, "state" | "backstop">> {
  return {
    now: now(),
    distances: seen ? distancesIn(seen) : {},
    dangers: seen && !line.settings.paused ? dangersIn(seen, line.settings.callLinePct) : [],
    call: state.phase === "ringing" ? await readReport(store, state.callId) : null,
  };
}

/** The nearest position whose guard would let the backstop cut it now. The guard checks all of this again on-chain. */
export function dueBackstop(seen: Look): WatchInput["backstop"] {
  if (seen.play) return duePlayBackstop(seen, seen.play.holdUntil);
  const slot = seen.reading?.slot ?? BigInt(0);
  const ready = ({ backstopCutBps, actLineBps, holdUntilSlot, lastActionSlot }: Guard, distancePct: number) =>
    backstopCutBps > 0 && distancePct * 100 <= actLineBps && slot > holdUntilSlot && slot - lastActionSlot >= COOLDOWN_SLOTS;
  for (const { symbol, distancePct } of seen.facts.positions) {
    const guarded = guardOf(seen, symbol);
    if (guarded && distancePct !== null && ready(guarded.guard, distancePct)) return { symbol, account: guarded.status.subaccount };
  }
  return null;
}

function duePlayBackstop({ facts }: Look, holdUntil: number): WatchInput["backstop"] {
  const [nearest] = facts.positions;
  const due = nearest && nearest.distancePct !== null && nearest.distancePct <= PLAY_ACT_LINE_PCT && facts.asOf >= holdUntil;
  return due ? { symbol: nearest.symbol, account: 0 } : null;
}

/** True only once the network says that it cut the position. A transaction that was merely sent can still be dropped. */
async function backstop(services: Services, user: string, seen: Look, symbol: string): Promise<boolean> {
  const { guard, phoenix, now } = services;
  if (seen.play) return !(await actOnPlay(services, user, { kind: "cut", symbol, bps: 5_000 }, "guard")).problem;
  const guarded = guardOf(seen, symbol);
  if (!guard || !guarded) return false;
  try {
    const result = await guard.backstop(guarded.status, await phoenix.marketAccounts(guarded.market), guarded.guard.actions);
    const outcome = result.sent ? await confirmation(services, result.signature, now() + CONFIRM_MS) : result.outcome;
    if (outcome?.kind === "failed") throw new KnownError("the transaction was refused; does the operator have SOL for fees?");
    return outcome?.kind === "done";
  } catch (error) {
    reportError("the backstop", error);
    return false;
  }
}
