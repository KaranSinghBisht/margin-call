import { REPOSITORY } from "./Header";
import styles from "./shell.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <p>Built for the Solana Perps and Prediction Markets hackathon, December 2026. Not made by Phoenix, and not financial advice.</p>
      <p>
        <a href={REPOSITORY}>Read the code</a>
      </p>
    </footer>
  );
}
