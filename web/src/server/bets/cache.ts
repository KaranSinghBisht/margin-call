interface Kept<T> {
  at: number;
  value: Promise<T>;
  /** A newer answer is on its way. */
  loading?: boolean;
}

/**
 * Answers by key, kept for `ttlMs`. A failed load isn't kept. For `staleMs` after that, the old answer is still given while a new one
 * loads, so that a phone call never has to wait for it.
 */
export function cache<T>(ttlMs: number, now: () => number, staleMs = 0) {
  const kept = new Map<string, Kept<T>>();

  function load(key: string, run: () => Promise<T>): Promise<T> {
    const entry: Kept<T> = { at: now(), value: run() };
    kept.set(key, entry);
    entry.value.catch(() => kept.get(key) === entry && kept.delete(key));
    return entry.value;
  }

  function refresh(key: string, old: Kept<T>, run: () => Promise<T>): void {
    old.loading = true;
    const at = now();
    run().then((value) => void kept.set(key, { at, value: Promise.resolve(value) }), () => void (old.loading = false));
  }

  const get = (key: string, run: () => Promise<T>): Promise<T> => {
    const hit = kept.get(key);
    const age = hit ? now() - hit.at : Infinity;
    if (!hit || age >= ttlMs + staleMs) return load(key, run);
    if (age >= ttlMs && !hit.loading) refresh(key, hit, run);
    return hit.value;
  };
  /** Keeps an answer that came along with another one. */
  const prime = (key: string, value: T) => void kept.set(key, { at: now(), value: Promise.resolve(value) });
  return { get, prime };
}
