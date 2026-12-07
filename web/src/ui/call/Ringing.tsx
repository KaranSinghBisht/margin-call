import { useEffect, useRef } from "react";
import { Handset } from "./Handset";
import styles from "./call.module.css";

interface Props {
  onAnswer: () => void;
  onIgnore: () => void;
  tone?: "night" | "day";
}

export function Ringing({ onAnswer, onIgnore, tone = "night" }: Props) {
  const answer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    answer.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className={styles.panel} data-tone={tone} role="group" aria-label="Incoming call">
      <p className={`voice ${styles.caption}`} role="status">
        Margin Call is calling.
      </p>
      <div className={styles.controls}>
        <button ref={answer} type="button" className={styles.control} data-kind="answer" onClick={onAnswer}>
          <span className={styles.disc}>
            <Handset />
          </span>
          Answer
        </button>
        <button type="button" className={styles.control} data-kind="ignore" onClick={onIgnore}>
          <span className={styles.disc}>
            <Handset down />
          </span>
          Let it ring
        </button>
      </div>
    </div>
  );
}
