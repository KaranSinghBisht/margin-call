/** Waits for the network to say what became of a transaction. */

import { reportError } from "../log";
import type { Services } from "../services";
import type { ChainOutcome } from "./outcome";

const PAUSE_MS = 300;

/** Null when it still isn't known at `until`. */
export async function confirmation({ guard, now, sleep }: Pick<Services, "guard" | "now" | "sleep">, signature: string, until: number): Promise<ChainOutcome | null> {
  for (;;) {
    const outcome = await guard?.outcome(signature).catch((error: unknown) => {
      reportError("checking a transaction", error);
      return null;
    });
    if (outcome) return outcome;
    if (now() + PAUSE_MS >= until) return null;
    await sleep(PAUSE_MS);
  }
}
