import type { CSSProperties } from "react";
import { type PositionFacts, shortName } from "@/core";
import { percent } from "../format";
import { altitudeOf } from "./altitude";
import styles from "./account.module.css";

const SHOWN = 6;

interface Props {
  positions: readonly PositionFacts[];
  callLinePct: number;
  actLinePct: number;
}

const at = (distancePct: number, place = 0) =>
  ({ "--altitude": altitudeOf(distancePct).toFixed(4), "--place": place.toFixed(4) }) as CSSProperties;

/** Every position at its height above liquidation. The table below says the same in words. */
export function Flight({ positions, callLinePct, actLinePct }: Props) {
  const flying = positions.filter((position) => position.distancePct !== null).slice(0, SHOWN);
  return (
    <div className={styles.flight} aria-hidden>
      <p className={styles.line} style={at(callLinePct)}>
        A connected phone rings at {percent(callLinePct, 0)}
      </p>
      <p className={styles.line} style={at(actLinePct)}>
        A guard cuts at {percent(actLinePct, 0)}
      </p>
      <ul>
        {flying.map((position, index) => (
          <li key={`${position.symbol}-${position.side}-${position.entryPrice}`} style={at(position.distancePct ?? 0, (index + 0.35) / flying.length)}>
            <span className={styles.dot} />
            <span className={styles.name}>
              {shortName(position)} {position.side}
              <b className="figures">{percent(position.distancePct ?? 0)}</b>
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.floor}>Liquidated</p>
    </div>
  );
}
