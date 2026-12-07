import { useState } from "react";
import { toE164 } from "@/core";
import type { LineView } from "@/server/line/view";
import accountStyles from "../account/account.module.css";
import { ApiProblem, type CodeSent, sendCode, signIn } from "./api";
import { Problem } from "./Problem";
import { useTask } from "./useTask";
import { useWallets, type Wallet } from "./wallets";
import styles from "./phone.module.css";

interface Props {
  onCode: (sent: CodeSent) => void;
  onSignedIn: (line: LineView) => void;
}

/** Asks for a number and a signature, or only a signature if this wallet connected a phone before. */
export function NumberForm({ onCode, onSignedIn }: Props) {
  const wallets = useWallets();
  const [phone, setPhone] = useState("");
  const [returning, setReturning] = useState(false);
  const { busy, problem, run } = useTask();

  const use = (wallet: Wallet) =>
    run(async () => {
      if (returning) return onSignedIn((await signIn(wallet)).line);
      const number = toE164(phone);
      if (!number) throw new ApiProblem("bad-phone");
      onCode(await sendCode(wallet, number));
    });

  return (
    <>
      <h1 className={`voice ${accountStyles.headline}`}>{returning ? "Welcome back." : "Which phone should it ring?"}</h1>
      <p className={accountStyles.detail}>
        {returning ? "Sign a message with the wallet you used before." : "Your wallet signs a message to show it’s yours. Then we ring you with a 4-digit code."}
      </p>
      <form className={styles.form} onSubmit={(event) => event.preventDefault()}>
        {!returning && (
          <label className={styles.field}>
            Phone number, with country code
            <input type="tel" autoComplete="tel" placeholder="+91 98765 43210" value={phone} maxLength={30} onChange={(event) => setPhone(event.target.value)} />
          </label>
        )}
        {wallets.length > 0 ? (
          <div className={styles.actions}>
            {wallets.map((wallet) => (
              <button key={wallet.name} type="button" className={styles.main} disabled={busy} onClick={() => use(wallet)}>
                Sign with {wallet.name}
              </button>
            ))}
          </div>
        ) : (
          <p>
            No Solana wallet found in this browser. On a computer, install one such as <a href="https://solflare.com">Solflare</a>. On a phone, open this page
            inside your wallet app.
          </p>
        )}
        {busy && <p role="status">Waiting for your wallet.</p>}
        <Problem text={problem} />
      </form>
      <button type="button" className={styles.quiet} disabled={busy} onClick={() => setReturning(!returning)}>
        {returning ? "Connect a new phone" : "Already connected a phone? Sign in"}
      </button>
    </>
  );
}
