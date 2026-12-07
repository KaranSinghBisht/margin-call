/** What the watcher remembers between passes. Only the pass writes the state; calls leave it a note instead. */

import { IDLE, type OtherCall, type WatchState } from "@/core";
import type { Store } from "../storage/store";

const stateKey = (wallet: string) => `watch:${wallet}`;
const noteKey = (wallet: string) => `watch-note:${wallet}`;
const HOUR = 3600;

export const readWatch = async (store: Store, wallet: string): Promise<WatchState> => (await store.get<WatchState>(stateKey(wallet))) ?? IDLE;
export const saveWatch = (store: Store, wallet: string, state: WatchState) => store.set(stateKey(wallet), state);

/** Tells the watcher about a call. A newer note about the same call replaces the older one. */
export const noteCall = (store: Store, wallet: string, call: OtherCall) => store.set(noteKey(wallet), call, { ttlSeconds: HOUR });

/** The note, if there is one, and forgets it. One that arrives while this runs stays for the next pass. */
export async function takeNote(store: Store, wallet: string): Promise<OtherCall | null> {
  const note = await store.get<OtherCall>(noteKey(wallet));
  if (note) await store.commit({ expect: [[noteKey(wallet), note]], remove: [noteKey(wallet)] });
  return note;
}

export const clearWatch = (store: Store, wallet: string) => store.delete(stateKey(wallet), noteKey(wallet));
