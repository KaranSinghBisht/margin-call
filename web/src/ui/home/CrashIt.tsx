"use client";

import Link from "next/link";
import { useState } from "react";
import { Hills } from "../desk/Hills";
import { dollars, percent, quantity } from "../format";
import { CALL_LINE_PCT, type Crash, factsOf, LOWEST_PCT, newCrash, press, slide } from "./crash";
import styles from "./crash.module.css";

const KEYS = [
  { key: "1", does: "Cut it in half" },
  { key: "2", does: "Close it" },
  { key: "3", does: "Hold" },
] as const;

/** What just happened, in the order someone would find out. */
function story(crash: Crash): { title: string; text: string } {
  const { positions, equityUsd } = factsOf(crash);
  const [position] = positions;
  const room = position?.distancePct ? `${percent(position.distancePct)} from liquidation` : "";
  switch (crash.moment) {
    case "safe":
      return { title: "Now crash it yourself.", text: `You’re long ${quantity(position.size)} SOL with $1,000 of your own. Drag the price down and watch the hill.` };
    case "ringing":
      return { title: "Your phone rings.", text: `You’re ${room}. Press a key, or keep dragging and let it ring.` };
    case "halved":
      return { title: "You pressed 1. Half is sold.", text: `${quantity(position.size)} SOL left, ${room}. You can go back to sleep.` };
    case "closed":
      return { title: "You pressed 2. You’re out.", text: `${dollars(equityUsd)} left, and nothing at risk.` };
    case "holding":
      return { title: "You pressed 3. It won’t touch it.", text: `You’re ${room}. While you hold, nobody cuts for you.` };
    case "guarded":
      return { title: "Nobody picked up, so it cut half.", text: `At 2% the program on Solana makes the cut you chose in advance. ${quantity(position.size)} SOL left, ${room}.` };
    case "liquidated":
      return { title: "You said hold, and it was liquidated.", text: `${dollars(equityUsd)} left. It warns you, but the decision is yours.` };
  }
}

/** The whole product in one slider. */
export function CrashIt() {
  const [crash, setCrash] = useState(newCrash);
  const facts = factsOf(crash);
  const { title, text } = story(crash);
  const price = facts.markets![0].price;
  const ringing = crash.moment === "ringing";
  return (
    <section className={styles.crash} data-moment={crash.moment}>
      <div className={styles.words}>
        <div role="status">
          <h2 className={`voice ${styles.title}`}>{title}</h2>
          <p className={styles.text}>{text}</p>
        </div>
        <div className={styles.keys} data-live={ringing} role="group" aria-label="Keys of the call">
          {KEYS.map(({ key, does }) => (
            <button key={key} type="button" disabled={!ringing} onClick={() => setCrash(press(crash, key))}>
              <span>{key}</span>
              {does}
            </button>
          ))}
        </div>
      </div>
      <Hills positions={facts.positions} callLinePct={CALL_LINE_PCT} />
      <div className={styles.controls}>
        <label className={styles.slider}>
          <span>
            SOL at <b className="figures">${price.toFixed(2)}</b>
          </span>
          <input
            type="range"
            min={LOWEST_PCT}
            max={0}
            step={0.5}
            value={crash.account.pretendPct}
            onChange={(event) => setCrash(slide(crash, Number(event.target.value)))}
            aria-valuetext={`SOL at $${price.toFixed(2)}`}
          />
        </label>
        <div className={styles.next}>
          <Link className={styles.go} href="/app">
            Do it with live prices
          </Link>
          <button type="button" className={styles.again} onClick={() => setCrash(newCrash())}>
            Start again
          </button>
        </div>
        <p className={styles.facts}>It looks at your positions every 15 seconds, and rings up to three times, a minute apart. It never has your wallet’s key.</p>
      </div>
    </section>
  );
}
