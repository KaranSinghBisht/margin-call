/** Connected phones. One phone belongs to one person, and one person has one phone. */

import { KnownError } from "../log";
import { clearWatch } from "../watch/memory";
import type { Store } from "../storage/store";

/** Play money, or the real account of the wallet that signed in. */
export type AccountKind = "play" | "phoenix";

export interface LineSettings {
  /** Which account the phone is about. */
  account: AccountKind;
  /** Ring when a position gets this close to liquidation, in percent. If an armed guard has a wider call line, that one counts. */
  callLinePct: number;
  /** No warning calls. The guard's backstop still works. */
  paused: boolean;
  /** A call every day at this minute of the day, in their time zone. Missing or null: none. */
  briefing?: { minute: number; timeZone: string } | null;
  /** A call every so many hours during the day. Missing or null: none. */
  updates?: { everyHours: number; timeZone: string } | null;
  /** Where they are, as their browser says. Missing until a page has told us. */
  timeZone?: string;
}

export interface Line {
  /** Encrypted, and bound to its owner. */
  phone: string;
  /** Finds the line for an incoming call without decrypting anything. */
  phoneIndex: string;
  /** The only form that leaves the server, such as "+91 •••• 3210". */
  masked: string;
  /** When it was connected. Sessions and calls from before that stop working. */
  since: number;
  settings: LineSettings;
}

export const DEFAULT_SETTINGS: LineSettings = { account: "play", callLinePct: 5, paused: false };

const ALL = "lines";
export const lineKey = (user: string) => `line:${user}`;
const ownerKey = (phoneIndex: string) => `phone:${phoneIndex}`;

export const getLine = (store: Store, user: string) => store.get<Line>(lineKey(user));
export const userOfPhone = (store: Store, phoneIndex: string) => store.get<string>(ownerKey(phoneIndex));
export const allUsers = (store: Store) => store.members(ALL);

/** Two people changing the same line at once is rare, and each round one of them gets through. */
const ROUNDS = 8;

/** Tries again from a fresh reading until nobody else wrote in between. `attempt` returns null to try again. */
async function settle<T>(attempt: () => Promise<{ result: T } | null>): Promise<T> {
  for (let round = 0; round < ROUNDS; round++) {
    const done = await attempt();
    if (done) return done.result;
  }
  throw new KnownError("a line kept changing while it was being saved");
}

/** Connects a phone. If it belonged to another user, or the user had another phone, the old connection ends in the same step. */
export async function connectLine(store: Store, user: string, line: Line): Promise<void> {
  const ended = await settle(async () => {
    const [old, owner] = await Promise.all([getLine(store, user), userOfPhone(store, line.phoneIndex)]);
    const former = owner && owner !== user ? owner : null;
    const formerLine = former ? await getLine(store, former) : null;
    const oldPhone = old && old.phoneIndex !== line.phoneIndex ? ownerKey(old.phoneIndex) : null;
    const done = await store.commit({
      expect: [[lineKey(user), old], [ownerKey(line.phoneIndex), owner], ...(former ? [[lineKey(former), formerLine] as const] : [])],
      set: [[lineKey(user), line], [ownerKey(line.phoneIndex), user]],
      remove: [...(oldPhone ? [oldPhone] : []), ...(former ? [lineKey(former)] : [])],
      join: [[ALL, user]],
      leave: former ? [[ALL, former]] : [],
    });
    return done ? { result: [user, ...(former ? [former] : [])] } : null;
  });
  await Promise.all(ended.map((one) => clearWatch(store, one)));
}

/** Changes only the settings, and only of this connection. Null if it was removed or replaced in the meantime. */
export function changeSettings(store: Store, user: string, since: number, change: Partial<LineSettings>): Promise<Line | null> {
  return settle(async () => {
    const line = await getLine(store, user);
    if (line?.since !== since) return { result: null };
    const changed = { ...line, settings: { ...line.settings, ...change } };
    return (await store.commit({ expect: [[lineKey(user), line]], set: [[lineKey(user), changed]] })) ? { result: changed } : null;
  });
}

/** Forgets everything about a line, unless it has been replaced by a newer one. */
export async function removeLine(store: Store, user: string, since: number): Promise<void> {
  const removed = await settle(async () => {
    const line = await getLine(store, user);
    if (line?.since !== since) return { result: false };
    const keys = [lineKey(user), ownerKey(line.phoneIndex)];
    return (await store.commit({ expect: [[lineKey(user), line]], remove: keys, leave: [[ALL, user]] })) ? { result: true } : null;
  });
  if (removed) await clearWatch(store, user);
}
