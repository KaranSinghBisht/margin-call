"use client";

import { useEffect, useRef } from "react";
import { PLAY_ACT_LINE_PCT, type PositionFacts } from "@/core";
import { altitudeOf } from "../account/altitude";
import { percent, result } from "../format";
import { Landscape, type Mood } from "./landscape";
import { CALL_LINE_PCT } from "./ringer";
import styles from "./stage.module.css";

const MOST = 5;
/** Leaves room above the highest peak for its label. */
const CEILING = 0.78;

const heightOf = ({ distancePct }: PositionFacts) => altitudeOf(distancePct ?? 60) * CEILING;

function moodOf({ distancePct }: PositionFacts, callLinePct: number): Mood {
  if (distancePct === null || distancePct > callLinePct) return "calm";
  return distancePct > PLAY_ACT_LINE_PCT ? "call" : "danger";
}

/** In a fixed order, so a hill never jumps to another place when the distances change. */
const ordered = (positions: PositionFacts[]) => [...positions].slice(0, MOST).sort((a, b) => a.assetId - b.assetId);
const placeOf = (index: number, count: number) => (index + 0.5) / count;

export function Hills({ positions, callLinePct = CALL_LINE_PCT }: { positions: PositionFacts[]; callLinePct?: number }) {
  const field = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const land = useRef<Landscape | null>(null);
  const shown = ordered(positions);

  useEffect(() => {
    if (!canvas.current) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lift = (id: string, height: number) => field.current?.querySelector<HTMLElement>(`[data-hill="${id}"]`)?.style.setProperty("--height", String(height));
    land.current = new Landscape(canvas.current, still, lift);
    return () => land.current?.stop();
  }, []);

  useEffect(() => {
    const hills = ordered(positions).map((position, index, all) => ({ id: position.symbol, at: placeOf(index, all.length), height: heightOf(position), mood: moodOf(position, callLinePct) }));
    land.current?.show(hills);
  }, [positions, callLinePct]);

  return (
    <div ref={field} className={styles.field}>
      <canvas ref={canvas} className={styles.land} aria-hidden />
      {shown.length > 0 && (
        <p className={styles.callLine} style={{ "--height": altitudeOf(callLinePct) * CEILING } as React.CSSProperties}>
          <span className={styles.long}>It calls you here, at {callLinePct}%</span>
          <span className={styles.short}>Calls at {callLinePct}%</span>
        </p>
      )}
      <ul>
        {shown.map((position, index) => (
          <li key={position.symbol} data-hill={position.symbol} data-mood={moodOf(position, callLinePct)} style={{ "--at": placeOf(index, shown.length) } as React.CSSProperties}>
            <b>
              {position.symbol} {position.side}
            </b>
            <span className="figures">{position.distancePct === null ? "Can’t be liquidated" : `${percent(position.distancePct)} from liquidation`}</span>
            <span className="figures">{Math.abs(position.pnlUsd) < 0.5 ? "About even" : result(position.pnlUsd)}</span>
          </li>
        ))}
      </ul>
      <p className={styles.floor}>{shown.length > 0 ? "Liquidated" : ""}</p>
    </div>
  );
}
