/** Encoders for the guard's six instructions: a 1-byte tag, then fixed little-endian fields. SPEC section 1. */

import { AccountRole, getAddressEncoder, type AccountMeta, type Address, type Instruction } from "@solana/kit";
import { settingsFlags, type GuardSettings } from "./account";
import { HAWKEYE_PROGRAM, PHOENIX_GLOBAL_CONFIG, PHOENIX_LOG_AUTHORITY, PHOENIX_PROGRAM, SYSTEM_PROGRAM } from "./addresses";

export const TAG = { arm: 0, update: 1, cut: 2, hold: 3, backstop: 4, disarm: 5 } as const;
/** The program's limit. How long that lasts depends on how fast Solana makes slots: 32 minutes at the 213 ms of December 2026. */
export const MAX_HOLD_SLOTS = 9_000;

/**
 * What a hold of that many minutes gets at the slot time measured just now: the slots to ask the program for, and the minutes they last.
 * When the program's limit cuts it short, the minutes say so, and that is what the voice then promises.
 */
export function holdFor(minutes: number, msPerSlot: number): { slots: number; minutes: number } {
  const wanted = Math.round((minutes * 60_000) / msPerSlot);
  if (wanted <= MAX_HOLD_SLOTS) return { slots: wanted, minutes };
  return { slots: MAX_HOLD_SLOTS, minutes: Math.floor((MAX_HOLD_SLOTS * msPerSlot) / 60_000) };
}

/** The Phoenix accounts of one market, from its public API. */
export interface MarketAccounts {
  assetId: number;
  orderbook: Address;
  splines: Address;
  perpAssetMap: Address;
  globalTraderIndex: readonly Address[];
  activeTraderBuffer: readonly Address[];
}

interface GuardKeys {
  guardProgram: Address;
  guard: Address;
}

const readonly = (address: Address): AccountMeta => ({ address, role: AccountRole.READONLY });
const writable = (address: Address): AccountMeta => ({ address, role: AccountRole.WRITABLE });
const signer = (address: Address): AccountMeta => ({ address, role: AccountRole.READONLY_SIGNER });
const payer = (address: Address): AccountMeta => ({ address, role: AccountRole.WRITABLE_SIGNER });

function settingsData(tag: number, settings: GuardSettings): Uint8Array {
  const data = new Uint8Array(42);
  const view = new DataView(data.buffer);
  data[0] = tag;
  data.set(getAddressEncoder().encode(settings.operator), 1);
  view.setUint16(33, settings.callLineBps, true);
  view.setUint16(35, settings.actLineBps, true);
  view.setUint16(37, settings.backstopCutBps, true);
  view.setUint16(39, settings.maxSlippageBps, true);
  data[41] = settingsFlags(settings);
  return data;
}

export interface ArmInput extends GuardKeys {
  owner: Address;
  traderAccount: Address;
  settings: GuardSettings;
}

/** Creates the guard. The owner signs and pays its rent. */
export function armInstruction({ guardProgram, owner, guard, traderAccount, settings }: ArmInput): Instruction {
  return {
    programAddress: guardProgram,
    accounts: [payer(owner), writable(guard), readonly(traderAccount), readonly(SYSTEM_PROGRAM)],
    data: settingsData(TAG.arm, settings),
  };
}

export function updateInstruction({ guardProgram, owner, guard, settings }: Omit<ArmInput, "traderAccount">): Instruction {
  return { programAddress: guardProgram, accounts: [signer(owner), writable(guard)], data: settingsData(TAG.update, settings) };
}

/** Closes the guard. Its rent goes back to the owner. */
export function disarmInstruction({ guardProgram, owner, guard }: GuardKeys & { owner: Address }): Instruction {
  return { programAddress: guardProgram, accounts: [payer(owner), writable(guard)], data: Uint8Array.of(TAG.disarm) };
}

/** The accounts of Cut and Backstop, in the order `program/src/market.rs` splits them. */
function marketAccounts(caller: Address, guard: Address, traderAccount: Address, market: MarketAccounts): AccountMeta[] {
  return [
    signer(caller),
    writable(guard),
    writable(traderAccount),
    readonly(PHOENIX_PROGRAM),
    readonly(HAWKEYE_PROGRAM),
    readonly(PHOENIX_LOG_AUTHORITY),
    writable(PHOENIX_GLOBAL_CONFIG),
    writable(market.perpAssetMap),
    writable(market.orderbook),
    writable(market.splines),
    ...market.globalTraderIndex.map(writable),
    ...market.activeTraderBuffer.map(writable),
  ];
}

export interface CutInput extends GuardKeys {
  operator: Address;
  traderAccount: Address;
  market: MarketAccounts;
  cutBps: number;
  expectedActions: bigint;
  /** The position that the owner agreed to cut, negative for a short. */
  agreedLots: bigint;
}

export function cutInstruction({ guardProgram, operator, guard, traderAccount, market, cutBps, expectedActions, agreedLots }: CutInput): Instruction {
  const data = new Uint8Array(25);
  const view = new DataView(data.buffer);
  data[0] = TAG.cut;
  view.setUint32(1, market.assetId, true);
  view.setUint16(5, cutBps, true);
  view.setBigUint64(7, expectedActions, true);
  view.setBigInt64(15, agreedLots, true);
  data[23] = market.globalTraderIndex.length;
  data[24] = market.activeTraderBuffer.length;
  return { programAddress: guardProgram, accounts: marketAccounts(operator, guard, traderAccount, market), data };
}

/** Anyone may send this; the guard decides whether it's time. */
export function backstopInstruction({ guardProgram, operator, guard, traderAccount, market, expectedActions }: Omit<CutInput, "cutBps" | "agreedLots">): Instruction {
  const data = new Uint8Array(15);
  const view = new DataView(data.buffer);
  data[0] = TAG.backstop;
  view.setUint32(1, market.assetId, true);
  view.setBigUint64(5, expectedActions, true);
  data[13] = market.globalTraderIndex.length;
  data[14] = market.activeTraderBuffer.length;
  return { programAddress: guardProgram, accounts: marketAccounts(operator, guard, traderAccount, market), data };
}

export interface HoldInput extends GuardKeys {
  operator: Address;
  slots: number;
  expectedActions: bigint;
}

export function holdInstruction({ guardProgram, operator, guard, slots, expectedActions }: HoldInput): Instruction {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  data[0] = TAG.hold;
  view.setUint32(1, slots, true);
  view.setBigUint64(5, expectedActions, true);
  return { programAddress: guardProgram, accounts: [signer(operator), writable(guard)], data };
}

/** First 8 bytes of sha256("global:delegate_trader"). */
const DELEGATE_TRADER = Uint8Array.of(3, 164, 192, 106, 119, 91, 122, 224);

/** Phoenix's own instruction: names the one key, besides the owner, that may trade the account. */
export function delegateTraderInstruction(input: { owner: Address; traderAccount: Address; positionAuthority: Address }): Instruction {
  return {
    programAddress: PHOENIX_PROGRAM,
    accounts: [
      readonly(PHOENIX_PROGRAM),
      readonly(PHOENIX_LOG_AUTHORITY),
      readonly(PHOENIX_GLOBAL_CONFIG),
      signer(input.owner),
      writable(input.traderAccount),
      readonly(input.positionAuthority),
    ],
    data: DELEGATE_TRADER,
  };
}
