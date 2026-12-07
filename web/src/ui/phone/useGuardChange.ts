import { type GuardChoices, type GuardedAccount, guardTransaction } from "./api";
import { useTask } from "./useTask";
import { connect, signAndSend, WalletProblem } from "./wallet-actions";
import type { Wallet } from "./wallets";

const CHECKS = 12;
const CHECK_EVERY_MS = 2_500;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const sameChoices = (now: GuardChoices | null, wanted: GuardChoices) =>
  now !== null && (Object.keys(wanted) as (keyof GuardChoices)[]).every((key) => now[key] === wanted[key]);

/** Switches a guard on or off, or changes it, with the owner's wallet. Done once Solana shows the change. */
export function useGuardChange(wallet: string, subaccount: number, refresh: () => Promise<GuardedAccount[]>) {
  const { busy, problem, run } = useTask();

  /** A sent transaction can still fail, so look until it shows. One look that fails says nothing about the transaction. */
  const settled = async (done: (now: GuardedAccount) => boolean) => {
    for (let check = 0; check < CHECKS; check++) {
      await pause(CHECK_EVERY_MS);
      const accounts = await refresh().catch(() => null);
      const now = accounts?.find((one) => one.subaccount === subaccount);
      if (now && done(now)) return;
    }
    throw new WalletProblem("Solana hasn’t confirmed it yet. Check your wallet’s history before trying again.");
  };

  const arm = (signer: Wallet, settings: GuardChoices) =>
    run(async () => {
      const owner = await connect(signer, wallet);
      const { transaction } = await guardTransaction(wallet, { action: "arm", subaccount, settings });
      await signAndSend(signer, owner, transaction);
      await settled((now) => now.armed && sameChoices(now.settings, settings));
    });

  const disarm = (signer: Wallet) =>
    run(async () => {
      const owner = await connect(signer, wallet);
      const { transaction } = await guardTransaction(wallet, { action: "disarm", subaccount });
      await signAndSend(signer, owner, transaction);
      await settled((now) => now.delegate !== "guard");
    });

  return { busy, problem, arm, disarm };
}
