import { useState } from "react";
import type { LineView } from "@/server/line/view";
import accountStyles from "../account/account.module.css";
import { type CodeSent, confirmCode } from "./api";
import { Problem } from "./Problem";
import { useTask } from "./useTask";
import styles from "./phone.module.css";

interface Props {
  sent: CodeSent;
  onConnected: (line: LineView) => void;
  onStartOver: () => void;
}

export function EnterCode({ sent, onConnected, onStartOver }: Props) {
  const [code, setCode] = useState("");
  const { busy, problem, run } = useTask();
  const check = () => run(async () => onConnected((await confirmCode(sent.setup, code)).line));
  return (
    <>
      <h1 className={`voice ${accountStyles.headline}`}>We’re ringing you.</h1>
      <p className={accountStyles.detail}>Answer {sent.phone}, press any key, and it reads out a 6-digit code.</p>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void check();
        }}
      >
        <label className={styles.field}>
          The code
          <input
            className="figures"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          />
        </label>
        <div className={styles.actions}>
          <button type="submit" className={styles.main} disabled={busy || code.length < 6}>
            Connect this phone
          </button>
        </div>
        <Problem text={problem} />
      </form>
      <button type="button" className={styles.quiet} onClick={onStartOver}>
        It didn’t ring. Start again
      </button>
    </>
  );
}
