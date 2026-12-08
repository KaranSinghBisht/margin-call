import {
  address, createKeyPairSignerFromPrivateKeyBytes, createSolanaRpcFromTransport, getAddressDecoder, getAddressEncoder, getBase64Decoder, getBase64Encoder,
  getCompiledTransactionMessageDecoder, getTransactionDecoder, type RpcTransport,
} from "@solana/kit";
import { describe, expect, it } from "vitest";
import { COMPUTE_BUDGET_PROGRAM, guardAddress, guardErrorCode, PHOENIX_PROGRAM, traderAccountAddress, type GuardErrorName } from "@/core/guard";
import { guardClient } from "./chain";
import { operatorFrom } from "./operator";

const PROGRAM = address("RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4");
const OWNER = address("Cu7JZ8C7pZfPGtoXKT9NbXbSoPmvPkyDsqPMCSkBDFh5");
const key = (fill: number) => getAddressDecoder().decode(new Uint8Array(32).fill(fill));
const operator = await createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(32).fill(7));
const market = { assetId: 3, orderbook: key(20), splines: key(21), perpAssetMap: key(22), globalTraderIndex: [key(23)], activeTraderBuffer: [key(24)] };
const traderAccount = await traderAccountAddress(OWNER);
const guardPda = await guardAddress(PROGRAM, traderAccount);

interface Call { method: string; params: unknown[] }

/** Answers RPC calls the way a node does, so kit turns them into its own results and errors. */
function client(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  const transport = (async ({ payload }: { payload: unknown }) => {
    const { method, params, id } = payload as Call & { id: string };
    calls.push({ method, params });
    const answer = answers[method];
    if (answer instanceof Error) throw answer;
    return { jsonrpc: "2.0", id, ...(answer as object) };
  }) as RpcTransport;
  const rpc = createSolanaRpcFromTransport(transport);
  return { calls, guard: guardClient({ program: PROGRAM, operator, rpc, priorityFee: 1_000 }) };
}

/** A minute of slots, as a node reports it. */
const minuteOf = (numSlots: number) => ({ numSlots, numTransactions: 1_000, numNonVoteTransactions: 400, samplePeriodSecs: 60, slot: 5 });
/** December 2026: a slot about every 213 ms. */
const samples = { result: [282, 279, 285, 281, 283].map(minuteOf) };
const blockhash = { result: { context: { slot: 5 }, value: { blockhash: "EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N", lastValidBlockHeight: 200 } } };
const custom = (name: GuardErrorName) => ({ InstructionError: [2, { Custom: guardErrorCode(name) }] });
const preflight = (err: unknown) => ({ error: { code: -32002, message: "Transaction simulation failed", data: { accounts: null, err, logs: [], unitsConsumed: 900 } } });
const status = { subaccount: 0, traderAccount, address: guardPda, guard: null, delegate: "guard", armed: true } as const;

const HALF = { bps: 5_000, agreedLots: BigInt(5_600) };

/** The message of the transaction that was sent last. */
function lastSent(calls: Call[]) {
  const wire = getBase64Encoder().encode(calls.at(-1)!.params[0] as string);
  const message = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(wire).messageBytes);
  if (message.version !== 0) throw new Error("expected a version 0 transaction");
  return message;
}

describe("sending", () => {
  it("signs a cut as the operator, with a compute budget in front", async () => {
    const { guard, calls } = client({ getLatestBlockhash: blockhash, sendTransaction: { result: "sig" } });
    const sent = await guard.cut(status, market, HALF, BigInt(9));
    expect(sent).toMatchObject({ sent: true });
    const message = lastSent(calls);
    expect(message.staticAccounts[0]).toBe(operator.address);
    const programs = message.instructions.map((instruction) => message.staticAccounts[instruction.programAddressIndex]);
    expect(programs).toEqual([COMPUTE_BUDGET_PROGRAM, COMPUTE_BUDGET_PROGRAM, PROGRAM]);
    expect([...message.instructions[1].data!]).toEqual([3, 0xe8, 3, 0, 0, 0, 0, 0, 0]);
    expect([...message.instructions[2].data!]).toEqual([2, 3, 0, 0, 0, 0x88, 0x13, 9, 0, 0, 0, 0, 0, 0, 0, 0xe0, 0x15, 0, 0, 0, 0, 0, 0, 1, 1]);
  });

  it.each([
    ["NotInDanger", "moved"], ["StaleActions", "stale"], ["OnHold", "waiting"], ["TooSoon", "waiting"], ["PositionChanged", "changed"], ["NoPosition", "closed"], ["NotReduced", "failed"], ["NotOperator", "failed"],
  ] as const)("reports %s as %s without sending anything", async (name, kind) => {
    const { guard } = client({ getLatestBlockhash: blockhash, sendTransaction: preflight(custom(name)) });
    expect(await guard.cut(status, market, HALF, BigInt(0))).toEqual({ sent: false, outcome: { kind } });
  });

  it("reports an error from Phoenix or the runtime as failed", async () => {
    for (const err of [{ InstructionError: [2, { Custom: 6001 }] }, { InstructionError: [2, "ProgramFailedToComplete"] }, "AccountNotFound", { InsufficientFundsForRent: { account_index: 0 } }]) {
      const { guard } = client({ getRecentPerformanceSamples: samples, getLatestBlockhash: blockhash, sendTransaction: preflight(err) });
      expect(await guard.hold(status, 30, BigInt(0))).toEqual({ sent: false, outcome: { kind: "failed" } });
    }
  });

  it("holds for minutes on the clock: it measures how fast slots come and asks the program for that many", async () => {
    const { guard, calls } = client({ getRecentPerformanceSamples: samples, getLatestBlockhash: blockhash, sendTransaction: { result: "sig" } });
    expect(await guard.hold(status, 20, BigInt(9))).toMatchObject({ sent: true });
    expect(calls.map((call) => call.method)).toEqual(["getRecentPerformanceSamples", "getLatestBlockhash", "sendTransaction"]);
    const message = lastSent(calls);
    // 1,410 slots in five minutes: 20 minutes are 5,640 slots. At the old 400 ms they would have been 3,000, which is under 11 minutes today.
    expect([...message.instructions[2].data!]).toEqual([3, 0x08, 0x16, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("never asks for more slots than the program allows", async () => {
    const fast = { result: [600, 600].map(minuteOf) };
    const { guard, calls } = client({ getRecentPerformanceSamples: fast, getLatestBlockhash: blockhash, sendTransaction: { result: "sig" } });
    await guard.hold(status, 30, BigInt(0));
    const message = lastSent(calls);
    expect([...message.instructions[2].data!].slice(0, 5)).toEqual([3, 0x28, 0x23, 0, 0]);
  });

  it("sends no hold when it can't measure the slot time, or the node's answer can't be right", async () => {
    for (const answer of [new Error("down"), { result: [] }, { result: [minuteOf(0)] }, { result: [minuteOf(60_000)] }, { result: [minuteOf(30)] }]) {
      const { guard, calls } = client({ getRecentPerformanceSamples: answer, getLatestBlockhash: blockhash, sendTransaction: { result: "sig" } });
      await expect(guard.hold(status, 30, BigInt(0))).rejects.toThrow();
      expect(calls.map((call) => call.method)).toEqual(["getRecentPerformanceSamples"]);
    }
  });

  it("keeps the signature when it can't tell whether the transaction got through", async () => {
    const { guard } = client({ getLatestBlockhash: blockhash, sendTransaction: new Error("socket closed") });
    const result = await guard.backstop(status, market, BigInt(0));
    expect(result).toEqual({ sent: true, signature: expect.stringMatching(/^[1-9A-HJ-NP-Za-km-z]{80,90}$/) });
  });

  it("sends nothing when it can't get a blockhash", async () => {
    const { guard, calls } = client({ getLatestBlockhash: new Error("down") });
    await expect(guard.cut(status, market, HALF, BigInt(0))).rejects.toThrow();
    expect(calls.map((call) => call.method)).toEqual(["getLatestBlockhash"]);
  });
});

describe("the outcome of a transaction", () => {
  const SIGNATURE = "5".repeat(87);
  const read = (value: unknown) => client({ getSignatureStatuses: { result: { context: { slot: 9 }, value: [value] } } }).guard.outcome(SIGNATURE);
  const seen = { slot: 8, confirmations: 1, status: { Ok: null } };

  it("is unknown until the network confirms it", async () => {
    expect(await read(null)).toBeNull();
    expect(await read({ ...seen, err: null, confirmationStatus: "processed" })).toBeNull();
    expect(await read({ ...seen, err: null, confirmationStatus: "confirmed" })).toEqual({ kind: "done" });
    expect(await read({ ...seen, err: null, confirmationStatus: "finalized" })).toEqual({ kind: "done" });
  });

  it("explains a failure on-chain", async () => {
    expect(await read({ ...seen, err: custom("NotInDanger"), confirmationStatus: "confirmed" })).toEqual({ kind: "moved" });
    expect(await read({ ...seen, err: { InstructionError: [2, { Custom: 1 }] }, confirmationStatus: "confirmed" })).toEqual({ kind: "failed" });
    expect(await read({ ...seen, err: "BlockhashNotFound", confirmationStatus: "confirmed" })).toEqual({ kind: "failed" });
  });
});

describe("reading guards", () => {
  const encode = (bytes: Uint8Array) => [getBase64Decoder().decode(bytes), "base64"];
  function guardBytes(change: { operator?: string } = {}) {
    const bytes = new Uint8Array(144);
    const view = new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode("MCGUARD1"));
    bytes.set(getAddressEncoder().encode(OWNER), 8);
    bytes.set(getAddressEncoder().encode(traderAccount), 40);
    bytes.set(getAddressEncoder().encode(address(change.operator ?? operator.address)), 72);
    view.setBigUint64(104, BigInt(4), true);
    [500, 200, 5000, 100].forEach((value, index) => view.setUint16(128 + index * 2, value, true));
    return bytes;
  }
  function traderBytes(positionAuthority: string) {
    const bytes = new Uint8Array(224);
    bytes.set([41, 97, 73, 105, 110, 214, 112, 9]);
    bytes.set(getAddressEncoder().encode(OWNER), 56);
    bytes.set(getAddressEncoder().encode(address(positionAuthority)), 120);
    return bytes;
  }
  const held = (owner: string, bytes: Uint8Array) => ({ owner, data: encode(bytes), executable: false, lamports: 1, rentEpoch: 0, space: bytes.length });
  async function read(guard: unknown, trader: unknown) {
    const { guard: reader, calls } = client({ getMultipleAccounts: { result: { context: { slot: 77 }, value: [guard, trader] } } });
    const reading = await reader.read(OWNER, [0, 0], 0);
    expect(calls[0].params[0]).toEqual([guardPda, traderAccount]);
    expect(reading.slot).toBe(BigInt(77));
    return reading.guards[0];
  }

  it("finds an armed guard", async () => {
    const guard = await read(held(PROGRAM, guardBytes()), held(PHOENIX_PROGRAM, traderBytes(guardPda)));
    expect(guard).toMatchObject({ subaccount: 0, address: guardPda, delegate: "guard", armed: true, guard: { callLineBps: 500, actLineBps: 200, actions: BigInt(4) } });
  });

  it.each([
    ["it was never created", null, guardPda, "guard"],
    ["it belongs to another program", held(key(9), guardBytes()), guardPda, "guard"],
    ["it names another operator", held(PROGRAM, guardBytes({ operator: key(9) })), guardPda, "guard"],
    ["the owner took trading back", held(PROGRAM, guardBytes()), OWNER, "nobody"],
    ["the owner chose another delegate", held(PROGRAM, guardBytes()), key(9), "someone else"],
  ])("isn't armed when %s", async (_, guard, authority, delegate) => {
    expect(await read(guard, held(PHOENIX_PROGRAM, traderBytes(authority)))).toMatchObject({ armed: false, delegate });
  });

  it("isn't armed without a real Phoenix account", async () => {
    expect(await read(held(PROGRAM, guardBytes()), null)).toMatchObject({ armed: false, delegate: null });
    expect(await read(held(PROGRAM, guardBytes()), held(key(9), traderBytes(guardPda)))).toMatchObject({ armed: false, delegate: null });
  });
});

describe("the operator key", () => {
  it("can be base58 or a JSON array, and never shows up in an error", async () => {
    const secret = new Uint8Array(64);
    secret.set(new Uint8Array(32).fill(7));
    secret.set(getAddressEncoder().encode(operator.address), 32);
    expect((await operatorFrom(JSON.stringify([...secret]))).address).toBe(operator.address);
    const error = await operatorFrom("[1,2,3]").catch((reason: unknown) => reason);
    expect(String(error)).toBe("KnownError: OPERATOR_SECRET_KEY isn't a valid 64-byte secret key");
  });
});
