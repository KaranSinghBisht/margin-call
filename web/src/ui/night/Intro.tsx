import Link from "next/link";
import styles from "./night.module.css";

export function Intro({ onStart }: { onStart: () => void }) {
  return (
    <div>
      <h1 className={`voice ${styles.headline}`}>Your phone rings before Phoenix liquidates you.</h1>
      <p className={styles.lead}>Press 1 and it cuts the position for you. Or call it yourself, ask how you&rsquo;re doing, and tell it what to do.</p>
      <div className={styles.ways}>
        <button type="button" className={styles.start} onClick={onStart}>
          Play the night SOL crashed
        </button>
        <Link className={styles.quiet} href="/app">
          Try it with $1,000 of play money
        </Link>
      </div>
      <p className={styles.note}>One minute, with sound. December 3, 2026: the prices are real, the account is made up.</p>
    </div>
  );
}
