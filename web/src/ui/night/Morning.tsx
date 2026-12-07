import Link from "next/link";
import { clockTime, dollars, quantity } from "../format";
import { NIGHT_END } from "./night-data";
import { type Choice, LIQUIDATED, pointAt } from "./replay";
import styles from "./night.module.css";

interface Props {
  choice: Choice;
  onAgain: () => void;
}

export function Morning({ choice, onAgain }: Props) {
  const kept = pointAt(choice, NIGHT_END);
  const alone = pointAt("none", NIGHT_END);
  return (
    <div className={styles.morning}>
      <h2 className={`voice ${styles.verdict}`}>
        {kept.open ? "It’s noon, and you still have your position." : "It’s noon, and you kept what was left."}
      </h2>
      <dl className={styles.outcomes}>
        <div>
          <dt>With Margin Call</dt>
          <dd className="figures">{dollars(kept.equityUsd)}</dd>
          <dd>{kept.open ? `${quantity(kept.size)} SOL still open` : "Nothing at risk"}</dd>
        </div>
        <div>
          <dt>Without it</dt>
          <dd className="figures">{dollars(alone.equityUsd)}</dd>
          <dd>{LIQUIDATED ? `Liquidated at ${clockTime(LIQUIDATED.t)}` : "Still open"}</dd>
        </div>
      </dl>
      <div className={styles.next}>
        <Link className={styles.start} href="/app">
          Try it with play money
        </Link>
        <button type="button" className={styles.quiet} onClick={onAgain}>
          Play it again and choose differently
        </button>
      </div>
    </div>
  );
}
