import liquidations from "../data/liquidations.json";
import styles from "./home.module.css";

const { wallets, closedUsd } = liquidations.untilNoon;

/** Continues the ground of the first screen. */
export function History() {
  return (
    <section className={styles.ground}>
      <div className={styles.columns}>
        <h2 className={`voice ${styles.title}`}>A margin call used to be a phone call.</h2>
        <div className={styles.prose}>
          <p>Your broker rang before closing your trade. Perps close it without asking.</p>
          <p>
            Between 11 PM and noon on December 3, Phoenix liquidated {wallets} wallets and closed ${(closedUsd / 1e6).toFixed(1)} million of
            their positions. Margin Call brings the phone call back.
          </p>
        </div>
      </div>
    </section>
  );
}
