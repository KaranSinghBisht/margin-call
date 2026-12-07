/** Every phone gets some free minutes. They count by phone, so a new account doesn't come with new ones. */

import type { Line } from "../line/lines";
import type { Services } from "../services";
import type { Store } from "../storage/store";

export const FREE_SECONDS = 20 * 60;
const KEEP_SECONDS = 400 * 24 * 3600;
const key = (phoneIndex: string) => `talked:${phoneIndex}`;

export const spend = (store: Store, phoneIndex: string, seconds: number) => store.increment(key(phoneIndex), Math.ceil(seconds), KEEP_SECONDS);

export const secondsLeft = async (store: Store, { phoneIndex }: Pick<Line, "phoneIndex">): Promise<number> =>
  Math.max(0, FREE_SECONDS - Number((await store.get<number>(key(phoneIndex))) ?? 0));

type Needed = Pick<Services, "store" | "now" | "config">;

const TWO_DAYS = 2 * 24 * 3600;
/** A call is billed as a minute at least, and counting it when it's placed keeps many at once from slipping past the limit. */
const LEAST_SECONDS = 60;
const dayKey = (now: number) => `talked-all:${new Date(now).toISOString().slice(0, 10)}`;

/** Everyone's calls together have a daily limit, so that no crowd can use up the money that the next day's calls need. */
export const openToday = async ({ store, now, config }: Needed): Promise<boolean> => Number((await store.get<number>(dayKey(now()))) ?? 0) < config.callMinutesADay * 60;

export const countPlaced = ({ store, now }: Pick<Needed, "store" | "now">) => store.increment(dayKey(now()), LEAST_SECONDS, TWO_DAYS);

/** The rest of a call that turned out longer than what was counted when it was placed. */
export async function countTalked({ store, now }: Pick<Needed, "store" | "now">, seconds: number): Promise<void> {
  if (seconds > LEAST_SECONDS) await store.increment(dayKey(now()), Math.ceil(seconds) - LEAST_SECONDS, TWO_DAYS);
}

/** Play money rings while the phone and the day have minutes left. A warning about real money always goes through, up to the phone's own limit. */
export const mayCall = async (services: Needed, line: Line): Promise<boolean> => line.settings.account === "phoenix" || ((await secondsLeft(services.store, line)) > 0 && (await openToday(services)));
