/** Reads several keys with one command, because storage charges by the command and the watcher never stops. */

import type { Change, SetOptions, Store } from "./store";

/**
 * The same store, with some answers ready. Each is given once. After that, or after a write to its key, the real store is asked, so
 * whoever reads again because something changed gets the change.
 */
export async function preload(store: Store, keys: readonly string[]): Promise<Store> {
  const values = await store.getMany(keys);
  const ready = new Map(keys.map((key, index) => [key, values[index]]));
  const forget = (changed: readonly string[]) => changed.forEach((key) => ready.delete(key));
  return {
    ...store,
    async get<T>(key: string) {
      if (!ready.has(key)) return store.get<T>(key);
      const value = ready.get(key) as T | null;
      ready.delete(key);
      return value;
    },
    set(key: string, value: unknown, options?: SetOptions) {
      forget([key]);
      return store.set(key, value, options);
    },
    delete(...gone: string[]) {
      forget(gone);
      return store.delete(...gone);
    },
    commit(change: Change) {
      forget([...change.expect, ...(change.set ?? [])].map(([key]) => key).concat(change.remove ?? []));
      return store.commit(change);
    },
    increment(key: string, by: number, ttlSeconds: number) {
      forget([key]);
      return store.increment(key, by, ttlSeconds);
    },
  };
}
