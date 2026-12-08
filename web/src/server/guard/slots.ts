/** How fast Solana makes slots right now. A hold is counted in slots, so its minutes need this in both directions. */

import { reportError } from "../log";
import type { Services } from "../services";

const REMEMBERED = "slot-ms";
/** The slot time changes with Solana's releases, not from minute to minute, so a measurement stays good for a while. */
const REMEMBER_SECONDS = 600;

type Needed = Pick<Services, "guard" | "store">;

/**
 * Measured from the node, or else the last measurement of the past ten minutes. Throws only when there is neither, because a guess
 * would have the voice promise a hold of the wrong length.
 */
export async function slotTime({ guard, store }: Needed, timeoutMs?: number): Promise<number> {
  if (!guard) throw new Error("There is no guard to measure for");
  try {
    const measured = await guard.slotMs(timeoutMs);
    // Written once per ten minutes, however often it's measured.
    await store.set(REMEMBERED, measured, { onlyIfNew: true, ttlSeconds: REMEMBER_SECONDS }).catch((error: unknown) => reportError("remembering the slot time", error));
    return measured;
  } catch (error) {
    const remembered = await store.get<number>(REMEMBERED);
    if (remembered === null) throw error;
    reportError("measuring the slot time", error);
    return remembered;
  }
}
