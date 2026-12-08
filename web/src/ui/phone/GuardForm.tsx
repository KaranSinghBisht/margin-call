import { useState } from "react";
import type { GuardChoices, GuardedAccount } from "./api";
import { Problem } from "./Problem";
import { useGuardChange } from "./useGuardChange";
import { canSend } from "./wallet-actions";
import { useWallets } from "./wallets";
import styles from "./phone.module.css";

const BACKSTOPS = [
  { bps: 5_000, label: "Cut it in half" },
  { bps: 10_000, label: "Close it" },
  { bps: 0, label: "Do nothing" },
];

interface Props {
  wallet: string;
  account: GuardedAccount;
  callLinePct: number;
  refresh: () => Promise<GuardedAccount[]>;
}

const DEFAULTS = { actLineBps: 200, backstopCutBps: 5_000, maxSlippageBps: 100, anytime: false };

/** The guard rings at the same line as the phone, and acts by itself at 2%, or at half the call line if that's closer. */
function withCallLine(choices: Omit<GuardChoices, "callLineBps">, callLinePct: number): GuardChoices {
  const callLineBps = Math.round(callLinePct * 100);
  return { ...choices, callLineBps, actLineBps: Math.min(DEFAULTS.actLineBps, Math.floor(callLineBps / 2)) };
}

const nameOf = ({ subaccount, symbols }: GuardedAccount) =>
  `${subaccount === 0 ? "Main account" : "Isolated position"}${symbols.length ? `: ${symbols.join(", ")}` : ""}`;

/** In the visitor's own time zone. */
const timeOfDay = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function stateOf({ delegate, onHold, holdUntil }: GuardedAccount): string {
  if (delegate !== "guard") return "Guard off";
  if (!onHold) return "Guard on";
  return holdUntil ? `On hold until ${timeOfDay(holdUntil)}` : "On hold";
}

export function GuardForm({ wallet, account, callLinePct, refresh }: Props) {
  const [chosen, setChoices] = useState<Omit<GuardChoices, "callLineBps">>(account.settings ?? DEFAULTS);
  const { busy, problem, arm, disarm } = useGuardChange(wallet, account.subaccount, refresh);
  const wallets = useWallets().filter(canSend);
  const choices = withCallLine(chosen, callLinePct);
  // A guard that answers to an old key of ours isn't armed, but it can still cut, so it must be possible to switch it off.
  const on = account.delegate === "guard";
  const oldKey = on && !account.armed && account.settings !== null;
  return (
    <form className={styles.guard} onSubmit={(event) => event.preventDefault()}>
      <h3>
        {nameOf(account)} <span>{stateOf(account)}</span>
      </h3>
      <fieldset disabled={busy}>
        <legend>If it gets to {choices.actLineBps / 100}% from liquidation and you haven’t told it to hold</legend>
        {BACKSTOPS.map(({ bps, label }) => (
          <label key={bps}>
            <input
              type="radio"
              name={`backstop-${account.subaccount}`}
              checked={choices.backstopCutBps === bps}
              onChange={() => setChoices({ ...choices, backstopCutBps: bps })}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <label>
        <input type="checkbox" checked={choices.anytime} disabled={busy} onChange={(event) => setChoices({ ...choices, anytime: event.target.checked })} />
        Let me cut by phone even when nothing is in danger
      </label>
      <Notes account={account} choices={choices} oldKey={oldKey} />
      {wallets.length === 0 && <p>Open this page in a browser with your Solana wallet to change the guard.</p>}
      <div className={styles.actions}>
        {!oldKey &&
          wallets.map((one) => (
            <button key={one.name} type="button" className={styles.dark} disabled={busy} onClick={() => arm(one, choices)}>
              {on ? "Save" : "Switch on"} with {one.name}
            </button>
          ))}
        {on &&
          wallets.map((one) => (
            <button key={one.name} type="button" className={styles.quiet} disabled={busy} onClick={() => disarm(one)}>
              Switch off with {one.name}
            </button>
          ))}
      </div>
      <p role="status">{busy && "Approve it in your wallet, then give Solana a few seconds."}</p>
      <Problem text={problem} />
    </form>
  );
}

/** What the owner should know about this guard before changing it. */
function Notes({ account: { armed, delegate, settings, subaccount }, choices, oldKey }: { account: GuardedAccount; choices: GuardChoices; oldKey: boolean }) {
  const oldLine = armed && settings && settings.callLineBps !== choices.callLineBps ? settings.callLineBps / 100 : null;
  const newLine = choices.callLineBps / 100;
  return (
    <>
      {oldLine !== null && (
        <p>
          {oldLine > newLine ? `The guard is still set to ${oldLine}%, so your phone rings there too.` : `The guard can only cut within ${oldLine}%.`} Save it
          again to use {newLine}%.
        </p>
      )}
      {oldKey && <p>This guard answers to a key we no longer use. Switch it off, then on again.</p>}
      {delegate === "someone else" && <p>Another key can trade this account now. Switching on the guard replaces it.</p>}
      {subaccount !== 0 && <p>If Phoenix asks you to sync this isolated account, switch the guard on again afterwards.</p>}
    </>
  );
}
