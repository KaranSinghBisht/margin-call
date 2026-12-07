import { SkyNow } from "./SkyNow";
import styles from "./account.module.css";

export function Loading() {
  return (
    <SkyNow>
      <div className={styles.scene}>
        <p data-words className={`voice ${styles.headline}`} role="status">
          Looking it up on Phoenix
        </p>
      </div>
    </SkyNow>
  );
}
