"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PixelEdge } from "../dots/PixelEdge";
import { ask } from "../phone/api";
import { lastScene } from "../flyover/scenes";
import { World } from "../flyover/World";
import styles from "./ending.module.css";

/** Rings louder and softer instead of switching on and off. */
function makeBell() {
  let wanted = 0;
  let level = 0;
  const ringing = () => (level += (wanted - level) * 0.18);
  return { scene: lastScene(ringing), ring: () => void (wanted = 1), hush: () => void (wanted = 0) };
}

/** Whether our watcher is running right now, or null while that isn't known. */
function useWatcher(): boolean | null {
  const [running, setRunning] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    // Without an answer the sentence stays away. A guess would promise something.
    ask<{ running: boolean }>("/api/watch").then(
      (status) => void (gone || setRunning(status.running)),
      () => undefined,
    );
    return () => void (gone = true);
  }, []);
  return running;
}

const WATCHER = {
  running: "Our watcher is running: a connected phone rings with every page closed.",
  stopped: "Our watcher isn’t running right now: a connected phone rings while its dashboard is open.",
};

/** Back over the three rooms, with one thing left to do. Reaching for the button makes their phones ring. */
export function Ending() {
  const [bell] = useState(makeBell);
  const watcher = useWatcher();
  useEffect(() => {
    // A finger can't hover, so there they just ring.
    if (window.matchMedia("(hover: none)").matches) bell.ring();
  }, [bell]);
  return (
    <section className={styles.ending}>
      <World scene={bell.scene} className={styles.world} />
      <div className={styles.shade} aria-hidden />
      <div className={styles.words}>
        <h2 className={`voice ${styles.title}`}>A margin call used to be a phone call.</h2>
        <p className={styles.text}>Your broker rang before closing your trade. An exchange on Solana knows your wallet, not your phone number. So Margin Call rings you: before a liquidation, when your bet on Jupiter or World wins, or every two hours if you ask it to. A stop-loss sells without asking. This asks you first, and only acts by itself if you don’t answer.</p>
        <Link className={styles.go} href="/app" onPointerEnter={bell.ring} onPointerLeave={bell.hush} onFocus={bell.ring} onBlur={bell.hush}>
          Open the dashboard
        </Link>
        <p className={styles.note}>You start with $1,000 of play money, at live prices.</p>
        {watcher !== null && <p className={styles.note}>{watcher ? WATCHER.running : WATCHER.stopped}</p>}
      </div>
      <PixelEdge colour="#050a22" />
    </section>
  );
}
