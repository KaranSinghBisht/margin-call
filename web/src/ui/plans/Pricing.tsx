import { Plans } from "./Plans";
import styles from "./plans.module.css";

/** What it costs, near the end of the front page. */
export function Pricing() {
  return (
    <section id="pricing" className={styles.pricing}>
      <h2 className={`voice ${styles.title}`}>The call that saves you is free.</h2>
      <p className={styles.text}>
        Warnings about your real positions never use up your minutes. You only pay for more time to talk: every lit window is one minute.
      </p>
      <Plans />
    </section>
  );
}
