/** Counts how often something happens in a fixed window. */

import type { Store } from "./storage/store";

export interface Limit {
  /** What is being counted, for example "think:ip". */
  name: string;
  max: number;
  seconds: number;
}

/** True if this use is within the limit. Every call counts, so a blocked caller stays blocked until the window ends. */
export async function within(store: Store, limit: Limit, who: string): Promise<boolean> {
  return (await store.increment(`limit:${limit.name}:${who}`, 1, limit.seconds)) <= limit.max;
}

/** Takes one use back, for something that didn't happen after all. */
export const giveBack = (store: Store, limit: Limit, who: string) => store.increment(`limit:${limit.name}:${who}`, -1, limit.seconds);

/** True if this use is within every limit. */
export async function withinAll(store: Store, uses: readonly (readonly [Limit, string])[]): Promise<boolean> {
  return (await Promise.all(uses.map(([limit, who]) => within(store, limit, who)))).every(Boolean);
}

/** Like `withinAll`, but a try that is refused doesn't count, so asking again doesn't make the wait longer. */
export async function takeAll(store: Store, uses: readonly (readonly [Limit, string])[]): Promise<boolean> {
  if (await withinAll(store, uses)) return true;
  await Promise.all(uses.map(([limit, who]) => giveBack(store, limit, who)));
  return false;
}
