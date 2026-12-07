import { FREE_MINUTES } from "@/core/plans";
import { Plans } from "./Plans";
import styles from "./plans.module.css";

/** What it costs, near the end of the front page. */
export function Pricing() {
  return (
    <section id="pricing" className={styles.pricing}>
      <h2 className={`voice ${styles.title}`}>The call that saves you is free.</h2>
      <p className={styles.text}>
        Warnings about your real positions never use up minutes. You only pay to talk, and every lit window is a minute. Until the paid plans open, everyone gets all that’s built, for {FREE_MINUTES} minutes.
      </p>
      <Plans />
    </section>
  );
}
