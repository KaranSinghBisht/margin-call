/**
 * Every call costs money, so every kind has a limit. They count by phone, because one phone can be moved from one account to another.
 * The limit for everyone together comes last, so that someone who is over their own can't use it up for the rest.
 */

import { giveBack, within, withinAll, type Limit } from "../limits";
import type { Line } from "../line/lines";
import type { Store } from "../storage/store";

const DAY = 24 * 3600;
const ASKED_FOR_BY_ALL = { name: "asked-calls", max: 200, seconds: DAY };
const WARNINGS = { name: "warning-calls", max: 30, seconds: DAY };
/** Kept back for when it gets much worse, so that a night of hovering around the line can't use up the call that matters. */
const URGENT_WARNINGS = { name: "urgent-calls", max: 10, seconds: DAY };

/** Briefings and updates have their own, so that they can't use up the calls that warn. */
const ROUTINE = { name: "routine-calls", max: 16, seconds: DAY };

/** A call that someone asked for, on the site or by ringing in. */
export const mayAsk = async (store: Store, { phoneIndex }: Line, own: readonly Limit[]): Promise<boolean> =>
  (await withinAll(store, own.map((limit) => [limit, phoneIndex] as const))) && (await within(store, ASKED_FOR_BY_ALL, "all"));

/** A call from the watcher. Returns the limit it counts towards, or null when there are none left. */
export async function takeWarning(store: Store, { phoneIndex }: Line, urgent: boolean): Promise<Limit | null> {
  if (await within(store, WARNINGS, phoneIndex)) return WARNINGS;
  return urgent && (await within(store, URGENT_WARNINGS, phoneIndex)) ? URGENT_WARNINGS : null;
}

export const takeRoutine = (store: Store, { phoneIndex }: Line): Promise<boolean> => within(store, ROUTINE, phoneIndex);

export const neverRang = (store: Store, { phoneIndex }: Line, taken: Limit) => giveBack(store, taken, phoneIndex);
