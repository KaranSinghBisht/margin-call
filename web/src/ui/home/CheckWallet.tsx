import { WalletForm } from "../account/WalletForm";
import styles from "./home.module.css";

export function CheckWallet() {
  return (
    <section className={styles.section}>
      <div className={styles.columns}>
        <h2 className={`voice ${styles.title}`}>How close are you?</h2>
        <div className={styles.prose}>
          <p>Paste the wallet you trade on Phoenix with. You&rsquo;ll see how far each position is from liquidation, and you can call and ask about it.</p>
          <WalletForm id="home-wallet" />
          <p className={styles.aside}>Reading only. No connection, no signature.</p>
        </div>
      </div>
    </section>
  );
}
