import Link from "next/link";
import { useState } from "react";
import type { LineView } from "@/server/line/view";
import accountStyles from "../account/account.module.css";
import { ringMe } from "./api";
import { Problem } from "./Problem";
import { useTask } from "./useTask";
import { shorten } from "./wallet-actions";
import styles from "./phone.module.css";

export function Connected({ line }: { line: LineView }) {
  const [ringing, setRinging] = useState(false);
  const { busy, problem, run } = useTask();
  const ring = (practice: boolean) =>
    run(async () => {
      setRinging(false);
      await ringMe(practice);
      setRinging(true);
    });
  return (
    <>
      <h1 className={`voice ${accountStyles.headline}`}>{line.settings.paused ? "Warning calls are paused." : "Your phone is connected."}</h1>
      <p className={accountStyles.detail}>
        It rings {line.phone} from {line.number}. Save that number and let it through Do Not Disturb, or it can’t wake you.
      </p>
      <p className={accountStyles.detail}>
        It watches the positions of <Link href={`/account?wallet=${line.wallet}`}>{shorten(line.wallet)}</Link>. Check that they’re the ones you mean.
      </p>
      <div className={styles.form}>
        <div className={styles.actions}>
          <button type="button" className={styles.main} disabled={busy} onClick={() => ring(true)}>
            Ring me with the practice night
          </button>
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => ring(false)}>
            Ring me about my account
          </button>
        </div>
        <p role="status">{ringing && "Your phone should ring in a few seconds."}</p>
        <Problem text={problem} />
      </div>
    </>
  );
}
