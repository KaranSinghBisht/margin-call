/** Talks to the guard program: reads guards, and sends Cut, Hold and Backstop signed by the operator. */

import {
  appendTransactionMessageInstructions,
  assertIsTransactionWithBlockhashLifetime,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
  type Rpc,
  type Signature,
  type SolanaRpcApi,
} from "@solana/kit";
import {
  backstopInstruction, COMPUTE_BUDGET_PROGRAM, cutInstruction, decodeGuard, decodeTraderKeys, guardAddress, holdInstruction, holdSlots, PHOENIX_PROGRAM,
  SYSTEM_PROGRAM, traderAccountAddress, TRADER_HEADER_LENGTH, type Guard, type MarketAccounts, type RecentBlockhash, type TraderKeys,
} from "@/core/guard";
import { outcomeOf, type ChainOutcome } from "./outcome";

/** One of a wallet's trader accounts and its guard. */
export interface GuardStatus {
  subaccount: number;
  traderAccount: Address;
  address: Address;
  guard: Guard | null;
  /** Who may trade the account besides its owner. Null when Phoenix has no such account. */
  delegate: "nobody" | "guard" | "someone else" | null;
  /** The guard exists, Phoenix lets it trade, and we are its operator. */
  armed: boolean;
}

export interface GuardReading {
  slot: bigint;
  guards: GuardStatus[];
}

export interface GuardClient {
  program: Address;
  operator: Address;
  /** Reads the guards of a wallet's trader accounts. */
  read(owner: Address, subaccounts: readonly number[], pdaIndex: number, timeoutMs?: number): Promise<GuardReading>;
  /** Each send returns the signature, or why the guard refused. If it throws, nothing was sent. */
  cut(status: GuardStatus, market: MarketAccounts, cut: AgreedCut, expectedActions: bigint, timeoutMs?: number): Promise<SendResult>;
  /** Puts the backstop off for that many minutes. The program counts in slots, so the slot time is measured first. */
  hold(status: GuardStatus, minutes: number, expectedActions: bigint, timeoutMs?: number): Promise<SendResult>;
  backstop(status: GuardStatus, market: MarketAccounts, expectedActions: bigint): Promise<SendResult>;
  /** Null while the network hasn't confirmed it. */
  outcome(signature: string): Promise<ChainOutcome | null>;
  recentBlockhash(): Promise<RecentBlockhash>;
  /** How long Solana takes for a slot right now, in milliseconds. Throws if the node can't say. */
  slotMs(timeoutMs?: number): Promise<number>;
}

export interface AgreedCut {
  bps: number;
  /** The position it was agreed for, negative for a short. */
  agreedLots: bigint;
}

export type SendResult = { sent: true; signature: string } | { sent: false; outcome: ChainOutcome };

export interface ChainConfig {
  program: Address;
  operator: KeyPairSigner;
  rpc: Rpc<SolanaRpcApi>;
  /** Price per compute unit, in millionths of a lamport. */
  priorityFee: number;
}

const READ_MS = 2_500;
const SEND_MS = 5_000;
/**
 * The most a transaction can have. On real accounts on mainnet, a cut took 250,000 to 700,000 with a few positions open and
 * 1,100,000 with 97 of them. `pnpm rehearse` shows it for any wallet. Spare units cost almost nothing.
 */
const CUT_UNITS = 1_400_000;
const HOLD_UNITS = 50_000;
/** Each sample is a minute of slots. Five of them even out a slow leader. */
const SLOT_SAMPLES = 5;
/** Solana has made slots in 400 ms and in about 213 ms. Anything far outside that is a node's mistake, not a measurement. */
const SLOT_MS = { least: 100, most: 1_000 };

/** Node only takes whole milliseconds. */
const within = (ms: number) => ({ abortSignal: AbortSignal.timeout(Math.max(1, Math.round(ms))) });

/** SetComputeUnitLimit and SetComputeUnitPrice. */
function budgetInstructions(units: number, price: number): Instruction[] {
  const limit = new Uint8Array(5);
  limit[0] = 2;
  new DataView(limit.buffer).setUint32(1, units, true);
  const fee = new Uint8Array(9);
  fee[0] = 3;
  new DataView(fee.buffer).setBigUint64(1, BigInt(Math.round(price)), true);
  return [limit, fee].map((data) => ({ programAddress: COMPUTE_BUDGET_PROGRAM, data }));
}

export function guardClient({ program, operator, rpc, priorityFee }: ChainConfig): GuardClient {
  async function recentBlockhash(timeoutMs = READ_MS): Promise<RecentBlockhash> {
    return (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send(within(timeoutMs))).value;
  }

  async function send(instruction: Instruction, units: number, timeoutMs = SEND_MS): Promise<SendResult> {
    const recent = await recentBlockhash(timeoutMs / 3);
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (empty) => setTransactionMessageFeePayerSigner(operator, empty),
      (unpaid) => setTransactionMessageLifetimeUsingBlockhash(recent, unpaid),
      (undated) => appendTransactionMessageInstructions([...budgetInstructions(units, priorityFee), instruction], undated),
    );
    const transaction = await signTransactionMessageWithSigners(message);
    assertIsTransactionWithBlockhashLifetime(transaction);
    const signature = getSignatureFromTransaction(transaction);
    try {
      await rpc.sendTransaction(getBase64EncodedWireTransaction(transaction), { encoding: "base64", preflightCommitment: "confirmed" }).send(within((timeoutMs * 2) / 3));
    } catch (error) {
      const outcome = outcomeOf(error);
      if (outcome) return { sent: false, outcome };
      // A timeout or a dropped connection says nothing about whether the transaction got through. Its signature will.
    }
    return { sent: true, signature };
  }

  async function slotMs(timeoutMs = READ_MS): Promise<number> {
    const samples = await rpc.getRecentPerformanceSamples(SLOT_SAMPLES).send(within(timeoutMs));
    const slots = samples.reduce((sum, sample) => sum + Number(sample.numSlots), 0);
    const ms = (samples.reduce((sum, sample) => sum + sample.samplePeriodSecs, 0) * 1_000) / slots;
    if (!(ms >= SLOT_MS.least && ms <= SLOT_MS.most)) throw new Error(`The node says a slot takes ${ms} ms`);
    return ms;
  }

  const keys = (status: GuardStatus) => ({ guardProgram: program, operator: operator.address, guard: status.address, traderAccount: status.traderAccount });

  async function hold(status: GuardStatus, minutes: number, expectedActions: bigint, timeoutMs = SEND_MS): Promise<SendResult> {
    const started = performance.now();
    const slots = holdSlots(minutes, await slotMs(timeoutMs / 4));
    return send(holdInstruction({ ...keys(status), slots, expectedActions }), HOLD_UNITS, timeoutMs - (performance.now() - started));
  }

  return {
    program,
    operator: operator.address,
    recentBlockhash: () => recentBlockhash(),
    slotMs,
    read: async (owner, subaccounts, pdaIndex, timeoutMs = READ_MS) => {
      const places = await guardPlaces(program, owner, subaccounts, pdaIndex);
      return readGuards(rpc, places, { program, operator: operator.address, owner }, timeoutMs);
    },
    cut: (status, market, { bps, agreedLots }, expectedActions, timeoutMs) =>
      send(cutInstruction({ ...keys(status), market, cutBps: bps, agreedLots, expectedActions }), CUT_UNITS, timeoutMs),
    hold,
    backstop: (status, market, expectedActions) => send(backstopInstruction({ ...keys(status), market, expectedActions }), CUT_UNITS),
    async outcome(signature) {
      const { value } = await rpc.getSignatureStatuses([signature as Signature]).send(within(READ_MS));
      const status = value[0];
      if (!status) return null;
      if (status.err) return outcomeOf(status.err) ?? { kind: "failed" };
      return status.confirmationStatus === "processed" ? null : { kind: "done" };
    },
  };
}

type Place = Pick<GuardStatus, "subaccount" | "traderAccount" | "address">;

function guardPlaces(program: Address, owner: Address, subaccounts: readonly number[], pdaIndex: number): Promise<Place[]> {
  return Promise.all(
    [...new Set(subaccounts)].map(async (subaccount) => {
      const traderAccount = await traderAccountAddress(owner, subaccount, pdaIndex);
      return { subaccount, traderAccount, address: await guardAddress(program, traderAccount) };
    }),
  );
}

/** Reads every guard and the start of its trader account at the same slot. */
async function readGuards(
  rpc: Rpc<SolanaRpcApi>,
  places: Place[],
  keys: { program: Address; operator: Address; owner: Address },
  timeoutMs: number,
): Promise<GuardReading> {
  const addresses = places.flatMap((place) => [place.address, place.traderAccount]);
  const dataSlice = { offset: 0, length: TRADER_HEADER_LENGTH };
  const { context, value } = await rpc.getMultipleAccounts(addresses, { encoding: "base64", commitment: "confirmed", dataSlice }).send(within(timeoutMs));
  const bytes = (index: number) => new Uint8Array(getBase64Encoder().encode(value[index]?.data[0] ?? ""));
  const guards = places.map((place, index): GuardStatus => {
    const guard = value[index * 2]?.owner === keys.program ? decodeGuard(bytes(index * 2)) : null;
    const trader = value[index * 2 + 1]?.owner === PHOENIX_PROGRAM ? decodeTraderKeys(bytes(index * 2 + 1)) : null;
    const delegate = trader && delegateOf(trader, place.address);
    const armed = delegate === "guard" && guard?.operator === keys.operator && guard.owner === keys.owner;
    return { ...place, guard, delegate, armed };
  });
  return { slot: context.slot, guards };
}

function delegateOf({ owner, positionAuthority }: TraderKeys, guard: Address): GuardStatus["delegate"] {
  if (positionAuthority === guard) return "guard";
  return positionAuthority === owner || positionAuthority === SYSTEM_PROGRAM ? "nobody" : "someone else";
}
