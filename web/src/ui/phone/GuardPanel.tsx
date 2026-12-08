import { useCallback, useEffect, useState } from "react";
import { ApiProblem, type GuardedAccount, readGuards } from "./api";
import { GuardForm } from "./GuardForm";
import styles from "./phone.module.css";
import { Problem } from "./Problem";
import { useTask } from "./useTask";
import { UNWATCHED, type Watched } from "./watched";

type Reading = { state: "loading" } | { state: "ready"; accounts: GuardedAccount[] } | { state: "missing"; code: string };

const MISSING: Record<string, string> = {
  "not-set-up": "This site isn’t connected to the guard yet. For now Margin Call can warn you and answer questions, but it can’t trade.",
  "no-account": "This wallet has no Phoenix account yet, so there’s nothing to guard.",
};

interface Props {
  wallet: string;
  callLinePct: number;
  /** Who of ours is looking at this account. */
  watched: Watched;
  /** Sets the connected phone to this account. */
  watchThis: () => Promise<void>;
}

/** The on-chain part: lets the program shrink positions when the owner says so, or close to liquidation. */
export function GuardPanel({ wallet, callLinePct, watched, watchThis }: Props) {
  const switching = useTask();
  const [reading, setReading] = useState<Reading>({ state: "loading" });
  const refresh = useCallback(async () => {
    const { accounts } = await readGuards(wallet);
    setReading({ state: "ready", accounts });
    return accounts;
  }, [wallet]);

  useEffect(() => {
    let gone = false;
    const show = (next: Reading) => {
      if (!gone) setReading(next);
    };
    readGuards(wallet).then(
      ({ accounts }) => show({ state: "ready", accounts }),
      (error: unknown) => show({ state: "missing", code: error instanceof ApiProblem ? error.code : "unavailable" }),
    );
    return () => {
      gone = true;
    };
  }, [wallet]);

  return (
    <section>
      <h2 className={styles.title}>Let it cut for you</h2>
      {reading.state === "loading" && <p>Looking at your Phoenix account.</p>}
      {reading.state === "missing" && <p className={styles.prose}>{MISSING[reading.code] ?? "We couldn’t read your Phoenix account. Reload the page in a minute."}</p>}
      {reading.state === "ready" && (
        <>
          <p className={styles.prose}>
            You hand your account’s trade-only key to a program on Solana. It can make a position smaller and nothing else, and you can take the key back here
            at any time.
          </p>
          {watched !== "day and night" && (
            <p className={styles.prose} role="note">
              <b>{UNWATCHED[watched]}</b>{" "}
              {watched === "another account" && (
                <button type="button" className={styles.quiet} disabled={switching.busy} onClick={() => switching.run(watchThis)}>
                  Watch my real account
                </button>
              )}
            </p>
          )}
          <Problem text={switching.problem} />
          {reading.accounts.map((account) => (
            <GuardForm key={`${account.subaccount} ${account.armed} ${account.delegate}`} wallet={wallet} account={account} callLinePct={callLinePct} refresh={refresh} />
          ))}
        </>
      )}
    </section>
  );
}
