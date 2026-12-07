import { useState } from "react";
import { type GuardChoices, type GuardedAccount, guardTransaction } from "./api";
import { Problem } from "./Problem";
import { useTask } from "./useTask";
import { canSend, connect, signAndSend, WalletProblem } from "./wallet-actions";
import { useWallets, type Wallet } from "./wallets";
import styles from "./phone.module.css";

const BACKSTOPS = [
  { bps: 5_000, label: "Cut it in half" },
  { bps: 10_000, label: "Close it" },
  { bps: 0, label: "Do nothing" },
];
const CHECKS = 12;
const CHECK_EVERY_MS = 2_500;

interface Props {
  wallet: string;
  account: GuardedAccount;
  callLinePct: number;
  refresh: () => Promise<GuardedAccount[]>;
}

const DEFAULTS = { actLineBps: 200, backstopCutBps: 5_000, maxSlippageBps: 100, anytime: false };

/** The guard rings at the same line as the phone, and acts by itself at half that distance or closer. */
function withCallLine(choices: Omit<GuardChoices, "callLineBps">, callLinePct: number): GuardChoices {
  const callLineBps = Math.round(callLinePct * 100);
  return { ...choices, callLineBps, actLineBps: Math.min(choices.actLineBps, Math.floor(callLineBps / 2)) };
}

const nameOf = ({ subaccount, symbols }: GuardedAccount) =>
  `${subaccount === 0 ? "Main account" : "Isolated position"}${symbols.length ? `: ${symbols.join(", ")}` : ""}`;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function GuardForm({ wallet, account, callLinePct, refresh }: Props) {
  const wallets = useWallets().filter(canSend);
  const [chosen, setChoices] = useState<Omit<GuardChoices, "callLineBps">>(account.settings ?? DEFAULTS);
  const choices = withCallLine(chosen, callLinePct);
  const { busy, problem, run } = useTask();
  const { subaccount, armed } = account;
  const oldLine = armed && account.settings && account.settings.callLineBps !== choices.callLineBps ? account.settings.callLineBps / 100 : null;

  /** Waits until Solana shows the change, because a sent transaction can still fail. */
  const settled = async (done: (now: GuardedAccount) => boolean) => {
    for (let check = 0; check < CHECKS; check++) {
      await pause(CHECK_EVERY_MS);
      const now = (await refresh()).find((one) => one.subaccount === subaccount);
      if (now && done(now)) return;
    }
    throw new WalletProblem("Solana hasn’t confirmed it yet. Check your wallet’s history before trying again.");
  };

  const send = (with_: Wallet, action: "arm" | "disarm") =>
    run(async () => {
      const owner = await connect(with_, wallet);
      const { transaction } = await guardTransaction(wallet, action === "arm" ? { action, subaccount, settings: choices } : { action, subaccount });
      await signAndSend(with_, owner, transaction);
      await settled((now) => (action === "disarm" ? !now.armed : now.armed && sameChoices(now.settings, choices)));
    });

  return (
    <form className={styles.guard} onSubmit={(event) => event.preventDefault()}>
      <h3>
        {nameOf(account)} <span>{armed ? "Guard on" : "Guard off"}</span>
      </h3>
      <fieldset disabled={busy}>
        <legend>If nobody picks up and it gets to {choices.actLineBps / 100}% from liquidation</legend>
        {BACKSTOPS.map(({ bps, label }) => (
          <label key={bps}>
            <input type="radio" name={`backstop-${subaccount}`} checked={choices.backstopCutBps === bps} onChange={() => setChoices({ ...choices, backstopCutBps: bps })} />
            {label}
          </label>
        ))}
      </fieldset>
      <label>
        <input type="checkbox" checked={choices.anytime} disabled={busy} onChange={(event) => setChoices({ ...choices, anytime: event.target.checked })} />
        Let me cut by phone even when nothing is in danger
      </label>
      {oldLine !== null && <p>The guard still uses {oldLine}%. Save it again to use {callLinePct}%.</p>}
      {account.delegate === "someone else" && <p>Another key can trade this account now. Switching on the guard replaces it.</p>}
      {wallets.length === 0 && <p>Open this page in a browser with your Solana wallet to change the guard.</p>}
      <div className={styles.actions}>
        {wallets.map((one) => (
          <button key={one.name} type="button" className={styles.dark} disabled={busy} onClick={() => send(one, "arm")}>
            {armed ? "Save" : "Switch on"} with {one.name}
          </button>
        ))}
        {armed &&
          wallets.map((one) => (
            <button key={one.name} type="button" className={styles.quiet} disabled={busy} onClick={() => send(one, "disarm")}>
              Switch off with {one.name}
            </button>
          ))}
      </div>
      <p role="status">{busy && "Approve it in your wallet, then give Solana a few seconds."}</p>
      <Problem text={problem} />
    </form>
  );
}

const sameChoices = (now: GuardChoices | null, wanted: GuardChoices) =>
  now !== null && (Object.keys(wanted) as (keyof GuardChoices)[]).every((key) => now[key] === wanted[key]);
