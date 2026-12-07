/**
 * Rehearses the guard on a real Phoenix account on mainnet: what would happen if its owner switched the guard on, and it then cut a position?
 * It only asks Solana to simulate. Nothing is signed and nothing is sent, so it works for any wallet.
 *
 *   pnpm rehearse <wallet>
 *
 * Uses SOLANA_RPC_URL from the environment or .env.local, or else Solana's public address.
 */

import { existsSync } from "node:fs";
import { address, createSolanaRpc, isAddress, type Address, type Base64EncodedWireTransaction, type Instruction } from "@solana/kit";
import type { GuardSettings } from "../src/core/guard/account";
import { COMPUTE_BUDGET_PROGRAM, guardAddress, traderAccountAddress } from "../src/core/guard/addresses";
import { guardErrorName } from "../src/core/guard/errors";
import { cutInstruction } from "../src/core/guard/instructions";
import { armInstructions, unsignedTransaction } from "../src/core/guard/transactions";
import { phoenixReader } from "../src/server/phoenix/reader";

const GUARD = address("RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4");
/** Any address will do for a simulation. This is the one our server uses. */
const OPERATOR = address("F6H5GPr2rPwgDcY9Ui6wex1LBCcCsVm8yQDnq6korK86");
const SETTINGS: GuardSettings = { operator: OPERATOR, callLineBps: 500, actLineBps: 200, backstopCutBps: 5_000, maxSlippageBps: 100, anytime: true };
/** The most a transaction can have. */
const UNITS = 1_400_000;

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const rpc = createSolanaRpc(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com");
const phoenix = phoenixReader("https://perp-api.phoenix.trade", Date.now);
const print = (text: string): void => void process.stdout.write(`${text}\n`);

function unitLimit(): Instruction {
  const data = new Uint8Array(5);
  data[0] = 2;
  new DataView(data.buffer).setUint32(1, UNITS, true);
  return { programAddress: COMPUTE_BUDGET_PROGRAM, data };
}

/** Says what went wrong in the guard's own words where it can. */
function reason(error: unknown): string {
  const text = JSON.stringify(error, (_, value: unknown) => (typeof value === "bigint" ? Number(value) : value));
  const code = /"Custom":(\d+)/.exec(text)?.[1];
  return (code && guardErrorName(Number(code))) || text;
}

async function simulate(owner: Address, instructions: Instruction[]): Promise<string> {
  const { value: recent } = await rpc.getLatestBlockhash().send();
  const transaction = unsignedTransaction(owner, instructions, recent) as Base64EncodedWireTransaction;
  const { value } = await rpc.simulateTransaction(transaction, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true }).send();
  return value.err ? `refused (${reason(value.err)})` : `works, with ${value.unitsConsumed} of ${UNITS} compute units`;
}

async function rehearse(owner: Address): Promise<void> {
  const account = await phoenix.readAccount(owner);
  if (!account || account.holdings.length === 0) return print("This wallet has no open positions on Phoenix.");
  // Nearest to liquidation first, like on the phone.
  const { subaccount, market: symbol, lots } = account.holdings[0];
  const { side, size, distancePct } = account.facts.positions[0];
  print(`${side} ${size} ${symbol}, ${distancePct === null ? "can't be liquidated" : `${distancePct.toFixed(1)}% from liquidation`}. ${account.holdings.length} open in all.`);
  const traderAccount = await traderAccountAddress(owner, subaccount, account.pdaIndex);
  const keys = { guardProgram: GUARD, operator: OPERATOR, traderAccount, guard: await guardAddress(GUARD, traderAccount), market: await phoenix.marketAccounts(symbol) };
  const arm = await armInstructions({ guardProgram: GUARD, owner, subaccount, pdaIndex: account.pdaIndex, settings: SETTINGS });
  const cut = (cutBps: number, agreed: number) => simulate(owner, [unitLimit(), ...arm, cutInstruction({ ...keys, cutBps, agreedLots: BigInt(agreed), expectedActions: BigInt(0) })]);
  print(`Switch the guard on:          ${await simulate(owner, arm)}`);
  print(`Then cut it in half:          ${await cut(5_000, lots)}`);
  print(`Then close it:                ${await cut(10_000, lots)}`);
  print(`Then cut the other way round: ${await cut(5_000, -lots)}`);
}

const wallet = process.argv[2] ?? "";
if (isAddress(wallet)) {
  rehearse(wallet).catch((error: unknown) => {
    // The address of the RPC can contain a key, so only the kind of error is shown.
    print(`It couldn't be rehearsed (${error instanceof Error ? error.name : "unknown error"}). Try again in a minute.`);
    process.exitCode = 1;
  });
} else {
  print("Usage: pnpm rehearse <wallet>");
  process.exitCode = 1;
}
