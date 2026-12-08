import { address, getAddressDecoder, getAddressEncoder, getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, type Address, type Blockhash, type Instruction } from "@solana/kit";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  armInstruction, armInstructions, backstopInstruction, cutInstruction, decodeGuard, decodeTraderKeys, disarmInstruction, disarmInstructions,
  guardAddress, guardErrorCode, guardErrorName, holdFor, holdInstruction, settingsProblem, traderAccountAddress, unsignedTransaction, updateInstruction,
  HAWKEYE_PROGRAM, MAX_HOLD_SLOTS, PHOENIX_GLOBAL_CONFIG, PHOENIX_LOG_AUTHORITY, PHOENIX_PROGRAM, SYSTEM_PROGRAM,
} from ".";
import { MAX_HOLD_MINUTES } from "../types";

/** An address made of one repeated byte, easy to spot in the encoded data. */
const key = (byte: number): Address => getAddressDecoder().decode(new Uint8Array(32).fill(byte));
const keyBytes = (byte: number): number[] => Array<number>(32).fill(byte);

const guardProgram = key(1);
const [owner, guard, traderAccount, operator] = [key(2), key(3), key(4), key(5)];
const settings = { operator, callLineBps: 500, actLineBps: 200, backstopCutBps: 5000, maxSlippageBps: 100, anytime: true };
const market = { assetId: 7, orderbook: key(6), splines: key(7), perpAssetMap: key(8), globalTraderIndex: [key(9), key(10)], activeTraderBuffer: [key(11)] };
const expectedActions = BigInt("0x0102030405060708");

const bytes = (instruction: Instruction) => [...(instruction.data ?? [])];
/** "w" writable, "s" signer, "ws" both, "r" neither. */
const roles = (instruction: Instruction) => (instruction.accounts ?? []).map(({ address: account, role }) => [account, ["r", "w", "s", "ws"][role]]);

describe("instruction data, byte for byte from SPEC section 1", () => {
  const settingsBytes = [...keyBytes(5), 0xf4, 0x01, 0xc8, 0x00, 0x88, 0x13, 0x64, 0x00, 0x01];
  const actionsBytes = [8, 7, 6, 5, 4, 3, 2, 1];

  it("Arm: tag, operator, call, act, backstop, slippage, flags", () => {
    expect(bytes(armInstruction({ guardProgram, owner, guard, traderAccount, settings }))).toEqual([0, ...settingsBytes]);
  });

  it("Update: the same fields", () => {
    expect(bytes(updateInstruction({ guardProgram, owner, guard, settings }))).toEqual([1, ...settingsBytes]);
    expect(bytes(updateInstruction({ guardProgram, owner, guard, settings: { ...settings, anytime: false } })).at(-1)).toBe(0);
  });

  it("Cut: tag, asset, cut, expected actions, agreed lots, index counts", () => {
    const cut = cutInstruction({ guardProgram, operator, guard, traderAccount, market, cutBps: 5000, expectedActions, agreedLots: BigInt(-2) });
    expect(bytes(cut)).toEqual([2, 7, 0, 0, 0, 0x88, 0x13, ...actionsBytes, 0xfe, 255, 255, 255, 255, 255, 255, 255, 2, 1]);
  });

  it("Hold: tag, slots, expected actions", () => {
    expect(bytes(holdInstruction({ guardProgram, operator, guard, slots: 9000, expectedActions }))).toEqual([3, 0x28, 0x23, 0, 0, ...actionsBytes]);
  });

  it("a hold asks for the slots its minutes take at the slot time of the day", () => {
    expect(holdFor(20, 400)).toEqual({ slots: 3_000, minutes: 20 });
    expect(holdFor(20, 212.8)).toEqual({ slots: 5_639, minutes: 20 });
    expect(holdFor(30, 213)).toEqual({ slots: 8_451, minutes: 30 });
    // The most the voice offers fits while a slot takes 200 ms or longer.
    expect(holdFor(MAX_HOLD_MINUTES, 200)).toEqual({ slots: MAX_HOLD_SLOTS, minutes: MAX_HOLD_MINUTES });
  });

  it("a hold the program cuts short says how long it really lasts", () => {
    expect(holdFor(30, 150)).toEqual({ slots: MAX_HOLD_SLOTS, minutes: 22 });
    expect(holdFor(60, 213)).toEqual({ slots: MAX_HOLD_SLOTS, minutes: 31 });
    expect(holdFor(60, 400)).toEqual({ slots: MAX_HOLD_SLOTS, minutes: 60 });
  });

  it("Backstop: tag, asset, expected actions, index counts", () => {
    expect(bytes(backstopInstruction({ guardProgram, operator, guard, traderAccount, market, expectedActions }))).toEqual([4, 7, 0, 0, 0, ...actionsBytes, 2, 1]);
  });

  it("Disarm: only the tag", () => {
    expect(bytes(disarmInstruction({ guardProgram, owner, guard }))).toEqual([5]);
  });
});

describe("accounts, in the program's order", () => {
  it("Cut and Backstop", () => {
    const expected = [
      [operator, "s"], [guard, "w"], [traderAccount, "w"], [PHOENIX_PROGRAM, "r"], [HAWKEYE_PROGRAM, "r"], [PHOENIX_LOG_AUTHORITY, "r"],
      [PHOENIX_GLOBAL_CONFIG, "w"], [key(8), "w"], [key(6), "w"], [key(7), "w"], [key(9), "w"], [key(10), "w"], [key(11), "w"],
    ];
    expect(roles(cutInstruction({ guardProgram, operator, guard, traderAccount, market, cutBps: 1, expectedActions, agreedLots: BigInt(1) }))).toEqual(expected);
    expect(roles(backstopInstruction({ guardProgram, operator, guard, traderAccount, market, expectedActions }))).toEqual(expected);
  });

  it("Arm, Update, Hold and Disarm", () => {
    expect(roles(armInstruction({ guardProgram, owner, guard, traderAccount, settings }))).toEqual([[owner, "ws"], [guard, "w"], [traderAccount, "r"], [SYSTEM_PROGRAM, "r"]]);
    expect(roles(updateInstruction({ guardProgram, owner, guard, settings }))).toEqual([[owner, "s"], [guard, "w"]]);
    expect(roles(holdInstruction({ guardProgram, operator, guard, slots: 1, expectedActions }))).toEqual([[operator, "s"], [guard, "w"]]);
    expect(roles(disarmInstruction({ guardProgram, owner, guard }))).toEqual([[owner, "ws"], [guard, "w"]]);
  });
});

describe("the guard account", () => {
  const data = Uint8Array.from([
    ...new TextEncoder().encode("MCGUARD1"), ...keyBytes(2), ...keyBytes(4), ...keyBytes(5),
    9, 0, 0, 0, 0, 0, 0, 0, 16, 39, 0, 0, 0, 0, 0, 0, 184, 51, 0, 0, 0, 0, 0, 0,
    0xf4, 0x01, 0xc8, 0x00, 0x88, 0x13, 0x64, 0x00, 1, 254, 0, 0, 0, 0, 0, 0,
  ]);

  it("decodes every field", () => {
    expect(data.length).toBe(144);
    expect(decodeGuard(data)).toEqual({ ...settings, owner, traderAccount, actions: BigInt(9), lastActionSlot: BigInt(10_000), holdUntilSlot: BigInt(13_240), bump: 254 });
  });

  it("reads the right bytes from the middle of a larger buffer", () => {
    const shifted = new Uint8Array(200);
    shifted.set(data, 8);
    expect(decodeGuard(shifted.subarray(8, 152))).toEqual(decodeGuard(data));
  });

  it("refuses anything else", () => {
    expect(decodeGuard(data.subarray(0, 143))).toBeNull();
    expect(decodeGuard(new Uint8Array(144))).toBeNull();
  });

  it("checks settings like the program does", () => {
    expect(settingsProblem(settings)).toBeNull();
    const bad = [{ callLineBps: 5001 }, { actLineBps: 0 }, { actLineBps: 500 }, { backstopCutBps: 10_001 }, { maxSlippageBps: 9 }, { maxSlippageBps: 501 }, { callLineBps: 500.5 }, { callLineBps: NaN }];
    for (const change of bad) expect(settingsProblem({ ...settings, ...change })).toEqual(expect.any(String));
  });
});

describe("addresses", () => {
  /** Read from mainnet on Dec 7: this account exists, belongs to Phoenix and names this wallet as its authority. */
  const wallet = address("1imt7zeK3mE17dvdfztuEDhfoCUwnK8RVcjRzxnXLba");
  const trader = address("HMvgP5p9oPz8PiKGXiEdYzZDnK7SwqDmfBRib6UUuQUk");

  it("finds a real trader account", async () => {
    expect(await traderAccountAddress(wallet)).toBe(trader);
    expect(await traderAccountAddress(wallet, 1)).not.toBe(trader);
  });

  it("gives each trader account its own guard", async () => {
    expect(await guardAddress(guardProgram, trader)).not.toBe(await guardAddress(guardProgram, traderAccount));
  });

  it("reads who may trade an account", () => {
    const header = new Uint8Array(224);
    header.set([41, 97, 73, 105, 110, 214, 112, 9]);
    header.set(getAddressEncoder().encode(owner), 56);
    header.set(getAddressEncoder().encode(guard), 120);
    expect(decodeTraderKeys(header)).toEqual({ owner, positionAuthority: guard });
    expect(decodeTraderKeys(header.subarray(0, 100))).toBeNull();
    expect(decodeTraderKeys(new Uint8Array(224))).toBeNull();
  });
});

describe("the owner's transactions", () => {
  const recent = { blockhash: key(42) as string as Blockhash, lastValidBlockHeight: BigInt(1) };

  it("arm the guard, then delegate trading to it", async () => {
    const [arm, delegate, ...rest] = await armInstructions({ guardProgram, owner, settings });
    const trader = await traderAccountAddress(owner);
    const guardKey = await guardAddress(guardProgram, trader);
    expect(rest).toEqual([]);
    expect(roles(arm)[1]).toEqual([guardKey, "w"]);
    expect(bytes(delegate)).toEqual([3, 164, 192, 106, 119, 91, 122, 224]);
    expect(roles(delegate)).toEqual([[PHOENIX_PROGRAM, "r"], [PHOENIX_LOG_AUTHORITY, "r"], [PHOENIX_GLOBAL_CONFIG, "r"], [owner, "s"], [trader, "w"], [guardKey, "r"]]);
  });

  it("take trading back before closing the guard", async () => {
    const [delegate, disarm] = await disarmInstructions({ guardProgram, owner });
    expect(roles(delegate).at(-1)).toEqual([owner, "r"]);
    expect(bytes(disarm)).toEqual([5]);
  });

  it("serialise unsigned, with only the owner's signature missing", async () => {
    const wire = unsignedTransaction(owner, await armInstructions({ guardProgram, owner, settings }), recent);
    const transaction = getTransactionDecoder().decode(getBase64Encoder().encode(wire));
    const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
    expect(transaction.signatures).toEqual({ [owner]: null });
    expect(message).toMatchObject({ version: 0, header: { numSignerAccounts: 1 } });
    expect(message.staticAccounts[0]).toBe(owner);
  });
});

it("names the program's errors", () => {
  expect(guardErrorName(0x4d43_0001)).toBe("BadInstruction");
  expect(guardErrorName(0x4d43_000c)).toBe("StaleActions");
  expect(guardErrorName(0x4d43_000e)).toBe("NotInDanger");
  expect(guardErrorName(0x4d43_0017)).toBe("Overflow");
  expect(guardErrorName(0x4d43_0018)).toBe("PositionChanged");
  expect([guardErrorName(0x4d43_0019), guardErrorName(1), guardErrorName(0)]).toEqual([null, null, null]);
  expect(guardErrorCode("NotInDanger")).toBe(0x4d43_000e);
});

/** The program is built at the same time as this client, so compare against its source while it's next door. */
describe.skipIf(!existsSync("../program/src/error.rs"))("matches the Rust source", () => {
  const source = (file: string) => readFileSync(`../program/src/${file}`, "utf8");

  it("has the same errors in the same order", () => {
    const body = /pub enum GuardError \{([\s\S]*?)\n\}/.exec(source("error.rs"))?.[1] ?? "";
    const names = [...body.matchAll(/^ {4}([A-Z]\w+)/gm)].map((match) => match[1]);
    expect(names).toEqual(names.map((_, index) => guardErrorName(0x4d43_0001 + index)));
    expect(guardErrorName(0x4d43_0001 + names.length)).toBeNull();
  });

  it("splits the accounts of a cut in the same order", () => {
    const body = /let \[([\s\S]*?)\] = accounts/.exec(source("market.rs"))?.[1] ?? "";
    expect(body.split(",").map((name) => name.trim()).filter(Boolean)).toEqual([
      "caller", "guard", "trader", "phoenix", "hawkeye", "log_authority", "global_config", "perp_asset_map", "orderbook", "splines", "indexes @ ..",
    ]);
  });
});
