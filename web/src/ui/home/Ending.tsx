"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PixelEdge } from "../dots/PixelEdge";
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

/** Back over the three rooms, with one thing left to do. Reaching for the button makes their phones ring. */
export function Ending() {
  const [bell] = useState(makeBell);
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
      </div>
      <PixelEdge colour="#050a22" />
    </section>
  );
}
