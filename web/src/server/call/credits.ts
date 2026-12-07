/** Every phone gets some free minutes. They count by phone, so a new account doesn't come with new ones. */

import { FREE_MINUTES } from "@/core/plans";
import type { Line } from "../line/lines";
import type { Services } from "../services";
import type { Store } from "../storage/store";

export const FREE_SECONDS = FREE_MINUTES * 60;
const KEEP_SECONDS = 400 * 24 * 3600;
const key = (phoneIndex: string) => `talked:${phoneIndex}`;

export const spend = (store: Store, phoneIndex: string, seconds: number) => store.increment(key(phoneIndex), Math.ceil(seconds), KEEP_SECONDS);

export const secondsLeft = async (store: Store, { phoneIndex }: Pick<Line, "phoneIndex">): Promise<number> =>
  Math.max(0, FREE_SECONDS - Number((await store.get<number>(key(phoneIndex))) ?? 0));

type Needed = Pick<Services, "store" | "now" | "config">;

/** Calls about play money, warnings about real money, and connecting a phone. Each has its own minutes, so none can use up another's. */
export type Pool = "play" | "real" | "setup";
const SHARE: Record<Pool, number> = { play: 1, real: 1, setup: 0.5 };

const TWO_DAYS = 2 * 24 * 3600;
/** A call is billed as a minute at least, and counting it when it's placed keeps many at once from slipping past the limit. */
const LEAST_SECONDS = 60;
export const dayKey = (pool: Pool, now: number) => `talked-all:${pool}:${new Date(now).toISOString().slice(0, 10)}`;
/** Warnings about real money also count by phone, because everyone is sure of some. */
const phoneKey = (phoneIndex: string, now: number) => `warned:${phoneIndex}:${new Date(now).toISOString().slice(0, 10)}`;
const SURE_SECONDS = 10 * 60;
/** And nobody gets more than this, however urgent, or one phone could empty the account that every phone depends on. */
const MOST_SECONDS = 60 * 60;

/** Who a call counts for: the day's minutes of its pool, and for a real warning the phone's own. */
export interface Counted {
  pool: Pool;
  phoneIndex: string | null;
  /** How many of the day's minutes one minute uses up, from `minutesFor`. Calls that are under way from before this was counted don't have it. */
  weight?: number;
}

async function count({ store, now }: Pick<Needed, "store" | "now">, { pool, phoneIndex, weight = 1 }: Counted, seconds: number): Promise<void> {
  const own = pool === "real" && phoneIndex ? store.increment(phoneKey(phoneIndex, now()), seconds, TWO_DAYS) : null;
  await Promise.all([store.increment(dayKey(pool, now()), Math.round(seconds * weight), TWO_DAYS), own]);
}

/** Everyone's calls together have a daily limit, so that no crowd can use up the money that the next day's calls need. */
export const openToday = async ({ store, now, config }: Needed, pool: Pool): Promise<boolean> =>
  Number((await store.get<number>(dayKey(pool, now()))) ?? 0) < config.callMinutesADay * 60 * SHARE[pool];

export const countPlaced = (services: Pick<Needed, "store" | "now">, call: Counted) => count(services, call, LEAST_SECONDS);

/** Corrects what was counted when the call was placed. One that was refused or never answered cost nothing. */
export async function countEnded(services: Pick<Needed, "store" | "now">, call: Counted, seconds: number): Promise<void> {
  const rest = seconds > 0 ? Math.max(0, Math.ceil(seconds) - LEAST_SECONDS) : -LEAST_SECONDS;
  if (rest !== 0) await count(services, call, rest);
}

/** Alerts, briefings and news, whatever they are about: while this phone and the day have minutes left. */
export const mayCall = async (services: Needed, line: Line): Promise<boolean> => (await secondsLeft(services.store, line)) > 0 && (await openToday(services, "play"));

/**
 * A warning about real money doesn't need free minutes. It rings while the day has some left, while this phone has had less than its own
 * share, and when it's urgent up to an hour a day, so that nobody else's calls can keep it from ringing.
 */
export async function mayWarn(services: Needed, line: Line, urgent: boolean): Promise<boolean> {
  if (line.settings.account !== "phoenix") return mayCall(services, line);
  const own = Number((await services.store.get<number>(phoneKey(line.phoneIndex, services.now()))) ?? 0);
  if (own < SURE_SECONDS) return true;
  return own < MOST_SECONDS && (urgent || (await openToday(services, "real")));
}
