/** Every phone gets some free minutes. They count by phone, so a new account doesn't come with new ones. */

import type { Line } from "../line/lines";
import type { Store } from "../storage/store";

export const FREE_SECONDS = 20 * 60;
const KEEP_SECONDS = 400 * 24 * 3600;
const key = (phoneIndex: string) => `talked:${phoneIndex}`;

export const spend = (store: Store, phoneIndex: string, seconds: number) => store.increment(key(phoneIndex), Math.ceil(seconds), KEEP_SECONDS);

export const secondsLeft = async (store: Store, { phoneIndex }: Pick<Line, "phoneIndex">): Promise<number> =>
  Math.max(0, FREE_SECONDS - Number((await store.get<number>(key(phoneIndex))) ?? 0));
