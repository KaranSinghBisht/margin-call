/** What the watcher remembers between passes. Only the pass writes the state; calls leave it a note instead. */

import { IDLE, type OtherCall, type WatchState } from "@/core";
import type { Store } from "../storage/store";

export const stateKey = (user: string) => `watch:${user}`;
export const noteKey = (user: string) => `watch-note:${user}`;
const HOUR = 3600;

export const readWatch = async (store: Store, user: string): Promise<WatchState> => (await store.get<WatchState>(stateKey(user))) ?? IDLE;
export const saveWatch = (store: Store, user: string, state: WatchState) => store.set(stateKey(user), state);

/** Tells the watcher about a call. A newer note about the same call replaces the older one. */
export const noteCall = (store: Store, user: string, call: OtherCall) => store.set(noteKey(user), call, { ttlSeconds: HOUR });

/** The note, if there is one, and forgets it. One that arrives while this runs stays for the next pass. */
export async function takeNote(store: Store, user: string): Promise<OtherCall | null> {
  const note = await store.get<OtherCall>(noteKey(user));
  if (note) await store.commit({ expect: [[noteKey(user), note]], remove: [noteKey(user)] });
  return note;
}

export const LAST_PASS = "watcher:last";
/** Two missed rounds and a bit. After that, the watcher counts as stopped. */
const STOPPED_AFTER_S = 45;
export const notePass = (store: Store, now: number) => store.set(LAST_PASS, now, { ttlSeconds: STOPPED_AFTER_S });
export const lastPass = (store: Store) => store.get<number>(LAST_PASS);

export const clearWatch = (store: Store, user: string) => store.delete(stateKey(user), noteKey(user));
