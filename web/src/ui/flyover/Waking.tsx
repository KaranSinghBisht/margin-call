import { PixelEdge } from "../dots/PixelEdge";
import { dollars } from "../format";
import { NIGHT_END } from "../night/night-data";
import { pointAt } from "../night/replay";
import styles from "./flyover.module.css";

const WITH = dollars(pointAt("half", NIGHT_END).equityUsd);
const WITHOUT = dollars(pointAt("none", NIGHT_END).equityUsd);

/** The second tear opens onto the same room, the next day. */
export function Waking() {
  return (
    <div className={styles.waking}>
      <h2 className={`voice ${styles.wakingTitle}`}>You wake up with {WITH}.</h2>
      <p className={styles.wakingText}>Without the call, the same account had {WITHOUT} at noon. Both were run through Phoenix’s own programs at that night’s prices.</p>
      <PixelEdge colour="#050a22" />
    </div>
  );
}
