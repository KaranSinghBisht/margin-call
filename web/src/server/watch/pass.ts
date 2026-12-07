/** One look at every connected line: ring, ring again, or let the backstop act. Meant to run every 15 seconds or so. */

import { joinCall, stepWatch, type WatchInput } from "@/core";
import type { Guard } from "@/core/guard";
import { guardOf, look, nearestDanger, PATIENT, scopesOf, type Look } from "../call/look";
import { ring } from "../call/place";
import { readReport } from "../call/reports";
import { newId } from "../call/tickets";
import { allWallets, getLine, type Line } from "../line/lines";
import { KnownError, reportError } from "../log";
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

export async function watchPass(services: Services): Promise<PassSummary> {
  const wallets = await allWallets(services.store);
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
  if (!(await store.set(lock, 1, { onlyIfNew: true, ttlSeconds: LOCK_SECONDS }))) return null;
  try {
    const line = await getLine(store, wallet);
    return line ? await step(services, wallet, line) : null;
  } finally {
    await store.delete(lock);
  }
}

async function step(services: Services, wallet: string, line: Line): Promise<Did> {
  const { store } = services;
  const seen = await look(services, wallet, PATIENT);
  const input = await gather(services, wallet, line, seen);
  let next = stepWatch(input);
  if (next.decision.kind === "backstop" && seen) {
    if (await backstop(services, seen, next.decision.symbol)) {
      await saveWatch(store, wallet, next.state);
      return "backstops";
    }
    // It couldn't act, so the person is the only one who can.
    next = stepWatch({ ...input, backstop: null });
  }
  if (next.decision.kind !== "ring" || next.state.phase !== "ringing") {
    await saveWatch(store, wallet, next.state);
    return null;
  }
  const callId = newId();
  // Saved before dialling: if this process dies now, the worst case is one call that counts as missed.
  await saveWatch(store, wallet, { ...next.state, callId });
  await ring(services, wallet, line, { callId, symbol: next.decision.symbol, practice: null });
  return "rang";
}

async function gather({ store, now }: Services, wallet: string, line: Line, seen: Look | null): Promise<WatchInput> {
  const note = await takeNote(store, wallet);
  const saved = await readWatch(store, wallet);
  const state = note ? joinCall(saved, note) : saved;
  return {
    state,
    now: now(),
    nearestPct: seen?.facts.positions[0]?.distancePct ?? null,
    danger: seen && !line.settings.paused ? nearestDanger(seen.facts, scopesOf(seen), line.settings.callLinePct) : null,
    call: state.phase === "ringing" ? await readReport(store, state.callId) : null,
    backstop: seen && dueBackstop(seen),
  };
}

/** The nearest position whose guard would let the backstop cut it now. The guard checks all of this again on-chain. */
export function dueBackstop(seen: Look): { symbol: string } | null {
  const slot = seen.reading?.slot ?? BigInt(0);
  const ready = ({ backstopCutBps, actLineBps, holdUntilSlot, lastActionSlot }: Guard, distancePct: number) =>
    backstopCutBps > 0 && distancePct * 100 <= actLineBps && slot > holdUntilSlot && slot - lastActionSlot >= COOLDOWN_SLOTS;
  for (const { symbol, distancePct } of seen.facts.positions) {
    const guarded = guardOf(seen, symbol);
    if (guarded && distancePct !== null && ready(guarded.guard, distancePct)) return { symbol };
  }
  return null;
}

/** True unless the backstop failed. If the price moved back, or someone else was faster, there is nothing left to do. */
async function backstop({ guard, phoenix }: Services, seen: Look, symbol: string): Promise<boolean> {
  const guarded = guardOf(seen, symbol);
  if (!guard || !guarded) return false;
  try {
    const result = await guard.backstop(guarded.status, await phoenix.marketAccounts(guarded.market), guarded.guard.actions);
    if (result.sent || result.outcome.kind !== "failed") return true;
    throw new KnownError("the transaction was refused; does the operator have SOL for fees?");
  } catch (error) {
    reportError("the backstop", error);
    return false;
  }
}
