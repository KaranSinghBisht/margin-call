/** Connected phones. One phone belongs to one wallet, and one wallet has one phone. */

import { KnownError } from "../log";
import { clearWatch } from "../watch/memory";
import type { Store } from "../storage/store";

export interface LineSettings {
  /** Ring when a position gets this close to liquidation, in percent. If an armed guard has a wider call line, that one counts. */
  callLinePct: number;
  /** No warning calls. The guard's backstop still works. */
  paused: boolean;
}

export interface Line {
  /** Encrypted, and bound to the wallet. */
  phone: string;
  /** Finds the line for an incoming call without decrypting anything. */
  phoneIndex: string;
  /** The only form that leaves the server, such as "+91 •••• 3210". */
  masked: string;
  /** When it was connected. Sessions and calls from before that stop working. */
  since: number;
  settings: LineSettings;
}

export const DEFAULT_SETTINGS: LineSettings = { callLinePct: 5, paused: false };

const ALL = "lines";
const lineKey = (wallet: string) => `line:${wallet}`;
const ownerKey = (phoneIndex: string) => `phone:${phoneIndex}`;

export const getLine = (store: Store, wallet: string) => store.get<Line>(lineKey(wallet));
export const walletOfPhone = (store: Store, phoneIndex: string) => store.get<string>(ownerKey(phoneIndex));
export const allWallets = (store: Store) => store.members(ALL);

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

/** Connects a phone. If it belonged to another wallet, or the wallet had another phone, the old connection ends in the same step. */
export async function connectLine(store: Store, wallet: string, line: Line): Promise<void> {
  const ended = await settle(async () => {
    const [old, owner] = await Promise.all([getLine(store, wallet), walletOfPhone(store, line.phoneIndex)]);
    const former = owner && owner !== wallet ? owner : null;
    const formerLine = former ? await getLine(store, former) : null;
    const oldPhone = old && old.phoneIndex !== line.phoneIndex ? ownerKey(old.phoneIndex) : null;
    const done = await store.commit({
      expect: [[lineKey(wallet), old], [ownerKey(line.phoneIndex), owner], ...(former ? [[lineKey(former), formerLine] as const] : [])],
      set: [[lineKey(wallet), line], [ownerKey(line.phoneIndex), wallet]],
      remove: [...(oldPhone ? [oldPhone] : []), ...(former ? [lineKey(former)] : [])],
      join: [[ALL, wallet]],
      leave: former ? [[ALL, former]] : [],
    });
    return done ? { result: [wallet, ...(former ? [former] : [])] } : null;
  });
  await Promise.all(ended.map((one) => clearWatch(store, one)));
}

/** Changes only the settings, and only of this connection. Null if it was removed or replaced in the meantime. */
export function changeSettings(store: Store, wallet: string, since: number, change: Partial<LineSettings>): Promise<Line | null> {
  return settle(async () => {
    const line = await getLine(store, wallet);
    if (line?.since !== since) return { result: null };
    const changed = { ...line, settings: { ...line.settings, ...change } };
    return (await store.commit({ expect: [[lineKey(wallet), line]], set: [[lineKey(wallet), changed]] })) ? { result: changed } : null;
  });
}

/** Forgets everything about a line, unless it has been replaced by a newer one. */
export async function removeLine(store: Store, wallet: string, since: number): Promise<void> {
  const removed = await settle(async () => {
    const line = await getLine(store, wallet);
    if (line?.since !== since) return { result: false };
    const keys = [lineKey(wallet), ownerKey(line.phoneIndex)];
    return (await store.commit({ expect: [[lineKey(wallet), line]], remove: keys, leave: [[ALL, wallet]] })) ? { result: true } : null;
  });
  if (removed) await clearWatch(store, wallet);
}
