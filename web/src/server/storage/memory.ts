/** Storage for tests and local development. It is gone when the process ends, and not shared between processes. */

import type { Change, SetOptions, Store } from "./store";

interface Entry {
  json: string;
  expiresAt: number;
}

export function memoryStore(now: () => number = Date.now): Store {
  const values = new Map<string, Entry>();
  const sets = new Map<string, Set<string>>();

  const read = (key: string): Entry | null => {
    const entry = values.get(key);
    if (!entry) return null;
    if (entry.expiresAt > now()) return entry;
    values.delete(key);
    return null;
  };
  const expiry = (ttlSeconds?: number) => (ttlSeconds ? now() + ttlSeconds * 1000 : Infinity);

  return {
    async get<T>(key: string) {
      const entry = read(key);
      return entry ? (JSON.parse(entry.json) as T) : null;
    },
    async getMany(keys: readonly string[]) {
      return keys.map((key) => JSON.parse(read(key)?.json ?? "null") as unknown);
    },
    async set(key: string, value: unknown, options: SetOptions = {}) {
      if (options.onlyIfNew && read(key)) return false;
      values.set(key, { json: JSON.stringify(value), expiresAt: expiry(options.ttlSeconds) });
      return true;
    },
    async delete(...keys: string[]) {
      for (const key of keys) values.delete(key);
    },
    async commit({ expect, set = [], remove = [], join = [], leave = [] }: Change) {
      const same = ([key, value]: readonly [string, unknown]) => (read(key)?.json ?? null) === (value === null ? null : JSON.stringify(value));
      if (!expect.every(same)) return false;
      for (const [key, value, ttl] of set) values.set(key, { json: JSON.stringify(value), expiresAt: ttl ? now() + ttl * 1000 : Infinity });
      for (const key of remove) values.delete(key);
      for (const [key, member] of join) sets.set(key, (sets.get(key) ?? new Set()).add(member));
      for (const [key, member] of leave) sets.get(key)?.delete(member);
      return true;
    },
    async increment(key: string, by: number, ttlSeconds: number) {
      const entry = read(key);
      const total = (entry ? Number(entry.json) : 0) + by;
      values.set(key, { json: String(total), expiresAt: entry?.expiresAt ?? expiry(ttlSeconds) });
      return total;
    },
    async addToSet(key: string, member: string) {
      sets.set(key, (sets.get(key) ?? new Set()).add(member));
    },
    async removeFromSet(key: string, member: string) {
      sets.get(key)?.delete(member);
    },
    async members(key: string) {
      return [...(sets.get(key) ?? [])];
    },
  };
}
