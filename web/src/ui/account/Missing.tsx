import Link from "next/link";
import { type MissingReason, PRACTICE } from "./account-state";
import { SkyNow } from "./SkyNow";
import { WalletForm } from "./WalletForm";
import styles from "./account.module.css";

const WORDS: Record<MissingReason, { title: string; detail: string }> = {
  "no-account": {
    title: "That wallet has no Phoenix account.",
    detail: "Check you pasted the wallet you trade with, or look at the practice account.",
  },
  "bad-address": {
    title: "That isn’t a Solana address.",
    detail: "It should be 32 to 44 letters and numbers. Copy it from your wallet and try again.",
  },
  unavailable: {
    title: "Phoenix isn’t answering right now.",
    detail: "Try again in a minute.",
  },
};

interface Props {
  reason: MissingReason | null;
}

/** Asks for a wallet, and explains if the last one didn't work. */
export function Missing({ reason }: Props) {
  const words = reason ? WORDS[reason] : { title: "How close are you?", detail: "Paste the wallet you trade on Phoenix with. Reading only: no connection, no signature." };
  return (
    <SkyNow>
      <div className={styles.scene}>
        <div data-words>
          <h1 className={`voice ${styles.headline}`}>{words.title}</h1>
          <p className={styles.detail}>{words.detail}</p>
          <div className={styles.lookup}>
            <WalletForm id="wallet" />
          </div>
          <p>
            <Link href={`/account?wallet=${PRACTICE}`}>Look at the practice account instead</Link>
          </p>
        </div>
      </div>
    </SkyNow>
  );
}
