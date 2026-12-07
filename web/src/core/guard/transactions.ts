/** The transactions the owner signs in their wallet: arming, changing and removing the guard. */

import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Blockhash,
  type Instruction,
} from "@solana/kit";
import type { GuardSettings } from "./account";
import { guardAddress, traderAccountAddress } from "./addresses";
import { armInstruction, delegateTraderInstruction, disarmInstruction, updateInstruction } from "./instructions";

export interface OwnerInput {
  guardProgram: Address;
  owner: Address;
  /** 0 is the cross-margin account. Each isolated position has its own number, and needs its own guard. */
  subaccount?: number;
  pdaIndex?: number;
}

async function keys({ guardProgram, owner, subaccount, pdaIndex }: OwnerInput) {
  const traderAccount = await traderAccountAddress(owner, subaccount, pdaIndex);
  return { guardProgram, owner, traderAccount, guard: await guardAddress(guardProgram, traderAccount) };
}

/** Creates the guard, then lets it trade the account. The guard can only ever shrink positions. */
export async function armInstructions(input: OwnerInput & { settings: GuardSettings }): Promise<Instruction[]> {
  const accounts = await keys(input);
  return [
    armInstruction({ ...accounts, settings: input.settings }),
    delegateTraderInstruction({ ...accounts, positionAuthority: accounts.guard }),
  ];
}

export async function updateInstructions(input: OwnerInput & { settings: GuardSettings }): Promise<Instruction[]> {
  return [updateInstruction({ ...(await keys(input)), settings: input.settings })];
}

/** Gives trading back to the owner alone, then closes the guard. */
export async function disarmInstructions(input: OwnerInput): Promise<Instruction[]> {
  const accounts = await keys(input);
  return [delegateTraderInstruction({ ...accounts, positionAuthority: input.owner }), disarmInstruction(accounts)];
}

export interface RecentBlockhash {
  blockhash: Blockhash;
  lastValidBlockHeight: bigint;
}

/** An unsigned transaction in base64, ready for a wallet's signTransaction or signAndSendTransaction. */
export function unsignedTransaction(feePayer: Address, instructions: readonly Instruction[], recent: RecentBlockhash): string {
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (empty) => setTransactionMessageFeePayer(feePayer, empty),
    (unpaid) => setTransactionMessageLifetimeUsingBlockhash(recent, unpaid),
    (undated) => appendTransactionMessageInstructions(instructions, undated),
  );
  return getBase64EncodedWireTransaction(compileTransaction(message));
}
