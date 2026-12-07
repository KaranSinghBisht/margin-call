import liquidations from "../data/liquidations.json";
import { Gradient } from "../dots/Gradient";
import styles from "./home.module.css";

const { wallets, closedUsd } = liquidations.untilNoon;

/** The last thing on the page: why this exists, and where it was built. */
export function BuiltOn() {
  return (
    <section className={styles.built}>
      <div className={styles.columns}>
        <h2 className={`voice ${styles.title}`}>A margin call used to be a phone call.</h2>
        <div className={styles.prose}>
          <p>
            Your broker rang before closing your trade. Perps close it without asking: between 11 PM and noon on December 3, Phoenix
            liquidated {wallets} wallets and closed ${(closedUsd / 1e6).toFixed(1)} million of their positions.
          </p>
          <p>Margin Call brings the phone call back. Built on Solana, for the Perps and Prediction Markets hackathon.</p>
        </div>
      </div>
      <div className={styles.dots}>
        <Gradient />
      </div>
    </section>
  );
}
