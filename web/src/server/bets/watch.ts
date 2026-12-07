/** Rings about bets: a win, or a big swing. Only when nothing more urgent is going on, and within the phone's daily limit. */

import { betNews, NO_NOTES, type BetNotes } from "@/core/bets/news";
import { takeWarning } from "../call/budget";
import { mayCall } from "../call/credits";
import type { Look } from "../call/look";
import { ring } from "../call/place";
import { newId } from "../call/tickets";
import type { Line } from "../line/lines";
import type { Services } from "../services";
import { noteCall } from "../watch/memory";
import { withBets } from "./read";

const KEEP = { ttlSeconds: 30 * 24 * 3600 };
export const betNotesKey = (user: string) => `bet-notes:${user}`;
/** The watcher looks every 15 seconds. Jupiter only needs to be asked this often. */
const WAIT_MS = 1_500;

/** True when it rang. Notes are kept either way, so the same news is never told twice. */
export async function ringAboutBets(services: Services, user: string, line: Line, seen: Look): Promise<boolean> {
  const { store, now } = services;
  if (line.settings.paused) return false;
  const { bets } = await withBets(services, user, seen.facts, seen.play, WAIT_MS, true);
  if (!bets) return false;
  const before = (await store.get<BetNotes>(betNotesKey(user))) ?? NO_NOTES;
  const { said, notes } = betNews(bets, before);
  if (!said) {
    if (JSON.stringify(notes) !== JSON.stringify(before)) await store.set(betNotesKey(user), notes, KEEP);
    return false;
  }
  const allowed = (await mayCall(services, line)) && (await takeWarning(store, line, false));
  if (!allowed) return false;
  // Saved before dialling, so a crash can't make it ring twice about the same thing.
  await store.set(betNotesKey(user), notes, KEEP);
  const callId = newId();
  await noteCall(store, user, { callId, placedAt: now(), symbol: "", chat: true });
  await ring(services, user, line, { callId, symbol: null, practice: null, because: { kind: "news", said } });
  return true;
}

export const forgetBetNotes = (store: Services["store"], user: string) => store.delete(betNotesKey(user));
