/** A daily limit on what the model may cost, kept in storage so every process shares it. */

import type { Store } from "../storage/store";

/** Claude Haiku 5.5: $0.10 per million input tokens and $0.50 per million output tokens, in billionths of a dollar per token. */
const INPUT_PRICE = 100;
const OUTPUT_PRICE = 500;
const PER_DOLLAR = 1e9;
const TWO_DAYS = 2 * 24 * 3600;

export const cost = (inputTokens: number, outputTokens: number) => inputTokens * INPUT_PRICE + outputTokens * OUTPUT_PRICE;

/**
 * Sets the most a request can cost aside before it is sent, so a burst of requests can't run past the limit together.
 * Returns a function that gives back what wasn't used, or null when the day's money is gone.
 */
export async function reserve(store: Store, dailyUsd: number, now: number, most: number): Promise<((actual: number) => Promise<void>) | null> {
  const key = `model-spend:${new Date(now).toISOString().slice(0, 10)}`;
  const giveBack = async (unused: number) => {
    if (unused > 0) await store.increment(key, -Math.floor(unused), TWO_DAYS);
  };
  if ((await store.increment(key, Math.ceil(most), TWO_DAYS)) <= dailyUsd * PER_DOLLAR) return (actual) => giveBack(most - actual);
  await giveBack(Math.ceil(most));
  return null;
}
