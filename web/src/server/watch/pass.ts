/** One look at every connected line: ring, ring again, or let the backstop act. Meant to run every 15 seconds or so. */

import { joinCall, noCallsLeft, notPlaced, stepWatch, type WatchInput, type WatchState } from "@/core";
import type { Guard } from "@/core/guard";
import { neverRang, takeWarning } from "../call/budget";
import { dangersIn, distancesIn, guardOf, look, PATIENT, type Look } from "../call/look";
import { ring } from "../call/place";
import { readReport } from "../call/reports";
import { newId } from "../call/tickets";
import { confirmation } from "../guard/confirmation";
import { allWallets, getLine, type Line } from "../line/lines";
import { KnownError, reportError } from "../log";
import { CallRefused } from "../phone/twilio";
import type { Services } from "../services";
import { readWatch, saveWatch, takeNote } from "./memory";

export interface PassSummary {
  lines: number;
  rang: number;
  backstops: number;
  failed: number;
}

type Did = "rang" | "backstops" | null;

const AT_ONCE = 5;
/** Longer than one line can take, so two passes never work on the same one. */
const LOCK_SECONDS = 45;
/** The guard's own rule between an action and the next backstop. */
const COOLDOWN_SLOTS = BigInt(25);
/** How long to wait for the network to confirm a backstop before ringing instead. */
const CONFIRM_MS = 8_000;

/** In a new order each time, so that a pass which runs out of time doesn't always skip the same lines. */
const shuffled = (wallets: string[]) => wallets.map((wallet) => ({ wallet, at: Math.random() })).sort((a, b) => a.at - b.at).map(({ wallet }) => wallet);

export async function watchPass(services: Services): Promise<PassSummary> {
  const wallets = shuffled(await allWallets(services.store));
  const summary: PassSummary = { lines: wallets.length, rang: 0, backstops: 0, failed: 0 };
  const work = async () => {
    for (let wallet = wallets.pop(); wallet; wallet = wallets.pop()) {
      try {
        const did = await watchLine(services, wallet);
        if (did) summary[did]++;
      } catch (error) {
        summary.failed++;
        reportError("watching a line", error);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return summary;
}

async function watchLine(services: Services, wallet: string): Promise<Did> {
  const { store } = services;
  const lock = `watching:${wallet}`;
  const mine = newId();
  if (!(await store.set(lock, mine, { onlyIfNew: true, ttlSeconds: LOCK_SECONDS }))) return null;
  try {
    const line = await getLine(store, wallet);
    return line ? await step(services, wallet, line) : null;
  } finally {
    // If this pass took too long, the lock may belong to the next one by now.
    await store.commit({ expect: [[lock, mine]], remove: [lock] });
  }
}

async function step(services: Services, wallet: string, line: Line): Promise<Did> {
  const { store } = services;
  const seen = await lookAt(services, wallet);
  const state = await stateOf(services, wallet);
  const input = { ...(await readings(services, line, seen, state)), state, backstop: seen && dueBackstop(seen) };
  let next = stepWatch(input);
  if (next.decision.kind === "backstop" && seen) {
    if (await backstop(services, seen, next.decision.symbol)) {
      await saveWatch(store, wallet, next.state);
      return "backstops";
    }
    // Nothing was cut, so the person may be the only one who can act. Whatever stopped it may also have ended the danger: look again.
    const now = await lookAt(services, wallet).catch((error: unknown) => {
      reportError("looking again after a refused backstop", error);
      return seen;
    });
    next = stepWatch({ ...(await readings(services, line, now, state)), state, backstop: null });
  }
  if (next.decision.kind !== "ring" || next.state.phase !== "ringing") {
    await saveWatch(store, wallet, next.state);
    return null;
  }
  await warn(services, wallet, line, next.state, next.decision.urgent);
  return "rang";
}

async function warn(services: Services, wallet: string, line: Line, state: Extract<WatchState, { phase: "ringing" }>, urgent: boolean): Promise<void> {
  const { store, now } = services;
  const taken = await takeWarning(store, line, urgent);
  if (!taken) {
    await saveWatch(store, wallet, noCallsLeft(state, now()));
    throw new KnownError("this phone has had all its warning calls for today");
  }
  const callId = newId();
  // Saved before dialling: if this process dies now, the worst case is one call that counts as missed.
  await saveWatch(store, wallet, { ...state, callId });
  try {
    await ring(services, wallet, line, { callId, symbol: state.symbol, practice: null });
  } catch (error) {
    if (error instanceof CallRefused) {
      await saveWatch(store, wallet, notPlaced(state, now()));
      await neverRang(store, line, taken);
    }
    throw error;
  }
}

/** Phoenix alone is enough to see the danger and ring. */
const lookAt = (services: Services, wallet: string) =>
  look(services, wallet, PATIENT, (error) => {
    reportError("reading a guard", error);
    return null;
  });

async function stateOf({ store }: Services, wallet: string): Promise<WatchState> {
  const note = await takeNote(store, wallet);
  const saved = await readWatch(store, wallet);
  return note ? joinCall(saved, note) : saved;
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
  const slot = seen.reading?.slot ?? BigInt(0);
  const ready = ({ backstopCutBps, actLineBps, holdUntilSlot, lastActionSlot }: Guard, distancePct: number) =>
    backstopCutBps > 0 && distancePct * 100 <= actLineBps && slot > holdUntilSlot && slot - lastActionSlot >= COOLDOWN_SLOTS;
  for (const { symbol, distancePct } of seen.facts.positions) {
    const guarded = guardOf(seen, symbol);
    if (guarded && distancePct !== null && ready(guarded.guard, distancePct)) return { symbol, account: guarded.status.subaccount };
  }
  return null;
}

/** True only once the network says that it cut the position. A transaction that was merely sent can still be dropped. */
async function backstop(services: Services, seen: Look, symbol: string): Promise<boolean> {
  const { guard, phoenix, now } = services;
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
