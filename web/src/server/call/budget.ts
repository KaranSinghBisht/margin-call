/**
 * Every call costs money, so every kind has a limit. They count by phone, because one phone can be moved from wallet to wallet.
 * The limit for everyone together comes last, so that someone who is over their own can't use it up for the rest.
 */

import { giveBack, within, withinAll, type Limit } from "../limits";
import type { Line } from "../line/lines";
import type { Store } from "../storage/store";

const DAY = 24 * 3600;
const ASKED_FOR_BY_ALL = { name: "asked-calls", max: 200, seconds: DAY };
const WARNINGS = { name: "warning-calls", max: 40, seconds: DAY };

/** A call that someone asked for, on the site or by ringing in. */
export const mayAsk = async (store: Store, { phoneIndex }: Line, own: readonly Limit[]): Promise<boolean> =>
  (await withinAll(store, own.map((limit) => [limit, phoneIndex] as const))) && (await within(store, ASKED_FOR_BY_ALL, "all"));

/** A call from the watcher. */
export const mayWarn = (store: Store, { phoneIndex }: Line) => within(store, WARNINGS, phoneIndex);
export const neverRang = (store: Store, { phoneIndex }: Line) => giveBack(store, WARNINGS, phoneIndex);
