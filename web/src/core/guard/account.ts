/** The guard account: 144 bytes, little-endian. Layout in SPEC section 1. */

import { getAddressDecoder, type Address } from "@solana/kit";

export const GUARD_LENGTH = 144;
const MAGIC = "MCGUARD1";
const ANYTIME = 1;

/** What the owner chooses. All lines and shares are in hundredths of a percent (500 = 5%). */
export interface GuardSettings {
  operator: Address;
  /** The operator may cut once the position is this close to liquidation. */
  callLineBps: number;
  /** The backstop may act once it is this close. */
  actLineBps: number;
  /** How much the backstop cuts. 0 = never. */
  backstopCutBps: number;
  /** Worst price allowed, measured from Phoenix's mark price. */
  maxSlippageBps: number;
  /** The operator may also cut when the position isn't in danger. */
  anytime: boolean;
}

export interface Guard extends GuardSettings {
  owner: Address;
  traderAccount: Address;
  /** Goes up by one on every cut, hold and backstop. */
  actions: bigint;
  lastActionSlot: bigint;
  holdUntilSlot: bigint;
  bump: number;
}

/** Returns null for anything that isn't a guard. Check the account's owner program before trusting it. */
export function decodeGuard(data: Uint8Array): Guard | null {
  if (data.length !== GUARD_LENGTH || new TextDecoder().decode(data.subarray(0, 8)) !== MAGIC) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const key = (offset: number) => getAddressDecoder().decode(data.subarray(offset, offset + 32));
  return {
    owner: key(8),
    traderAccount: key(40),
    operator: key(72),
    actions: view.getBigUint64(104, true),
    lastActionSlot: view.getBigUint64(112, true),
    holdUntilSlot: view.getBigUint64(120, true),
    callLineBps: view.getUint16(128, true),
    actLineBps: view.getUint16(130, true),
    backstopCutBps: view.getUint16(132, true),
    maxSlippageBps: view.getUint16(134, true),
    anytime: (view.getUint8(136) & ANYTIME) !== 0,
    bump: view.getUint8(137),
  };
}

/** The same bounds the program checks. Returns what's wrong, or null. */
export function settingsProblem(settings: Omit<GuardSettings, "operator">): string | null {
  const { callLineBps, actLineBps, backstopCutBps, maxSlippageBps } = settings;
  if (![callLineBps, actLineBps, backstopCutBps, maxSlippageBps].every(Number.isInteger)) return "Settings must be whole numbers.";
  if (callLineBps > 5_000) return "The call line can be at most 50%.";
  if (actLineBps <= 0 || actLineBps >= callLineBps) return "The act line must be above 0% and below the call line.";
  if (backstopCutBps < 0 || backstopCutBps > 10_000) return "The backstop can cut between 0% and 100%.";
  if (maxSlippageBps < 10 || maxSlippageBps > 500) return "Slippage must be between 0.1% and 5%.";
  return null;
}

export const settingsFlags = (settings: GuardSettings) => (settings.anytime ? ANYTIME : 0);
