/** Connected phones. One phone belongs to one wallet, and one wallet has one phone. */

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

/** Connects a phone. If it belonged to another wallet, or the wallet had another phone, the old connection ends. */
export async function connectLine(store: Store, wallet: string, line: Line): Promise<void> {
  const formerWallet = await walletOfPhone(store, line.phoneIndex);
  if (formerWallet && formerWallet !== wallet) await removeLine(store, formerWallet);
  await removeLine(store, wallet);
  // Listed first: the watcher skips a wallet without a line, but would never see a line that isn't listed.
  await store.addToSet(ALL, wallet);
  await store.set(ownerKey(line.phoneIndex), wallet);
  await store.set(lineKey(wallet), line);
}

/** Null if the line was removed in the meantime. */
export async function changeSettings(store: Store, wallet: string, line: Line, change: Partial<LineSettings>): Promise<Line | null> {
  const changed = { ...line, settings: { ...line.settings, ...change } };
  return (await store.set(lineKey(wallet), changed, { onlyIfThere: true })) ? changed : null;
}

/** Forgets everything about a line. */
export async function removeLine(store: Store, wallet: string): Promise<void> {
  const line = await getLine(store, wallet);
  await store.delete(lineKey(wallet), ...(line ? [ownerKey(line.phoneIndex)] : []));
  await store.removeFromSet(ALL, wallet);
  await clearWatch(store, wallet);
}
