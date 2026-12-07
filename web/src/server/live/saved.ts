/** A live call between two moments. Kept in storage, so it goes on if the connection drops or the live voice fails. */

import type { OpenCall, Waiting } from "../call/tickets";
import type { Store } from "../storage/store";

export interface SavedCall {
  call: OpenCall;
  /** What we said last. At first, that's the opening. */
  said: string;
  /** Null until the live voice has taken over. */
  startedAt: number | null;
  /** A transaction whose result hasn't been told yet. */
  waiting: Waiting | null;
}

const KEEP = { ttlSeconds: 15 * 60 };
const key = (id: string) => `live:${id}`;

export const saveCall = (store: Store, id: string, saved: SavedCall) => store.set(key(id), saved, KEEP);
export const savedCall = (store: Store, id: string) => store.get<SavedCall>(key(id));
/** True for the first connection only. */
export const claimCall = (store: Store, id: string) => store.set(`${key(id)}:claimed`, 1, { ...KEEP, onlyIfNew: true });
