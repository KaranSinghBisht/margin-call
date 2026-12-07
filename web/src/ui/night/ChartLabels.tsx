import { clockTime, dollars, quantity } from "../format";
import { LIQUIDATION_TIMES, NIGHT_END, NIGHT_START } from "./night-data";
import { ACCOUNT, LEVERAGE, LIQUIDATED } from "./replay";
import styles from "./night.module.css";

const HOUR = 3_600_000;
const HOURS = Array.from({ length: (NIGHT_END - NIGHT_START) / HOUR + 1 }, (_, index) => NIGHT_START + index * HOUR);
const share = (ms: number) => (ms - NIGHT_START) / (NIGHT_END - NIGHT_START);

interface Props {
  /** What saved the position, once the old liquidation price has been crossed. */
  savedBy: "call" | "guard" | null;
  size: number;
}

function describe(size: number): string {
  if (size === 0) return "No position";
  if (size < ACCOUNT.size) return `Long ${quantity(size)} SOL after the cut`;
  return `Long ${quantity(size)} SOL at ${LEVERAGE}x with ${dollars(ACCOUNT.collateralUsd)}`;
}

/** Words that belong to the picture. The stage moves them and fills in the changing numbers. */
export function ChartLabels({ savedBy, size }: Props) {
  return (
    <>
      <div className={styles.clock}>
        <p className={`figures ${styles.time}`} data-live="clock" />
        <p className={styles.day}>
          <span data-live="day" />, New York
        </p>
        <p className={styles.position}>{describe(size)}</p>
      </div>
      <div className={styles.labels} data-open={size > 0} aria-hidden>
        <p className={`figures ${styles.price}`} data-live="price" />
        <p className={`figures ${styles.room}`}>
          <span data-live="room" /> left
        </p>
        <p className={`figures ${styles.groundLabel}`}>
          Liquidated below <span data-live="ground" />
        </p>
        {LIQUIDATED && savedBy && (
          <p className={styles.marker}>
            {clockTime(LIQUIDATED.t)}
            <br />
            Without the {savedBy}, liquidated here
          </p>
        )}
        <ol className={styles.hours}>
          {HOURS.map((ms, index) => (
            <li key={ms} style={{ "--share": share(ms) } as React.CSSProperties} data-minor={index % 3 !== 1}>
              {clockTime(ms).replace(":00", "")}
            </li>
          ))}
        </ol>
      </div>
      <p className={styles.legend}>
        Each lit window is one of the {LIQUIDATION_TIMES.length} wallets liquidated on Phoenix that night. It goes dark when it happened.
      </p>
    </>
  );
}
