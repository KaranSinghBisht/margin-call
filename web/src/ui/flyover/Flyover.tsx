"use client";

import { useEffect, useRef, useState } from "react";
import { NoWebGL } from "./gl/program";
import { FlyoverStage, type Moment, START } from "./stage";
import { STORIES } from "./stories";
import { BEATS, type BeatName } from "./timeline";
import { Waking } from "./Waking";
import styles from "./flyover.module.css";

const prefersStillness = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The first screen tears open onto a small world seen from above. Scrolling flies you through one night in it. */
export function Flyover() {
  const root = useRef<HTMLElement>(null);
  const world = useRef<HTMLCanvasElement>(null);
  const rift = useRef<HTMLCanvasElement>(null);
  const [moment, setMoment] = useState<Moment>(START);
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    if (flat || !root.current || !world.current || !rift.current) return;
    try {
      return new FlyoverStage({ root: root.current, world: world.current, rift: rift.current }, prefersStillness(), setMoment).attach();
    } catch (error) {
      if (!(error instanceof NoWebGL)) throw error;
      queueMicrotask(() => setFlat(true));
    }
  }, [flat]);

  return (
    <section ref={root} className={styles.flyover} data-flat={flat} data-layer={moment.layer} aria-label="One night, three phone calls">
      <div className={styles.stage}>
        <canvas ref={world} className={styles.world} aria-hidden />
        <div className={styles.shade} aria-hidden />
        <ol className={styles.beats}>
          {BEATS.map(({ name }) => (
            <Beat key={name} name={name} shown={flat || moment.beat === name} lines={flat ? Infinity : moment.lines} />
          ))}
        </ol>
        <Waking />
        <canvas ref={rift} className={styles.rift} aria-hidden />
      </div>
    </section>
  );
}

function Beat({ name, shown, lines }: { name: BeatName; shown: boolean; lines: number }) {
  const { title, text, call } = STORIES[name];
  return (
    <li className={styles.beat} data-shown={shown}>
      <h2 className={`voice ${styles.title}`}>{title}</h2>
      {text && <p className={styles.text}>{text}</p>}
      {name === "crash" && <Tape />}
      {call && (
        <ul className={styles.call}>
          {call.map((line, index) => (
            <li key={line.text} data-from={line.from} data-said={shown && index < lines}>
              <span className="visually-hidden">{line.from === "it" ? "Margin Call: " : "You: "}</span>
              {line.text}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** The clock and the price move with the scroll. The stage writes them. */
function Tape() {
  return (
    <dl className={`figures ${styles.tape}`}>
      <div>
        <dt>New York</dt>
        <dd data-live="clock" />
      </div>
      <div>
        <dt>SOL</dt>
        <dd data-live="price" />
      </div>
      <div>
        <dt>From liquidation</dt>
        <dd data-live="room" />
      </div>
    </dl>
  );
}
