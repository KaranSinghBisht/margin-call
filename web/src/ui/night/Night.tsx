"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CallPanel } from "../call/CallPanel";
import { phone } from "../call/phone-audio";
import { Ringing } from "../call/Ringing";
import { Header } from "../shell/Header";
import { ChartLabels } from "./ChartLabels";
import { IDLE, NightDirector, type Screen } from "./director";
import { Intro } from "./Intro";
import { Morning } from "./Morning";
import { Opening } from "./Opening";
import { NightStage } from "./stage";
import { Watching } from "./Watching";
import styles from "./night.module.css";

const QUESTIONS = ["How am I doing?", "What if SOL drops to 60?", "Where do I get liquidated?"];
const WHEN_CLOSED = ["How am I doing?", "How much is my account worth?"];

const prefersStillness = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function createNight() {
  const stage = new NightStage();
  return { stage, director: new NightDirector(stage, phone, prefersStillness) };
}

function savedBy(screen: Screen): "call" | "guard" | null {
  if (!screen.wouldBeGone) return null;
  return screen.choice === "half" || screen.choice === "close" ? "call" : "guard";
}

/** The first screen: one real night, one phone call. */
export function Night() {
  const [{ stage, director }] = useState(createNight);
  const screen = useSyncExternalStore(director.subscribe, director.getScreen, () => IDLE);
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!root.current || !canvas.current) return;
    const detach = stage.attach(root.current, canvas.current);
    return () => {
      director.stop();
      detach();
    };
  }, [stage, director]);

  return (
    <section ref={root} className={styles.night} data-phase={screen.phase} aria-label="The night of December 3">
      <canvas ref={canvas} className={styles.canvas} aria-hidden />
      <Header />
      <ChartLabels savedBy={savedBy(screen)} size={screen.size} />
      <Opening gone={screen.phase !== "idle"} onPickUp={director.start} />
      <div className={styles.words} data-words>
        {screen.phase === "idle" && <Intro onStart={director.start} />}
        {screen.phase === "ringing" && <Ringing onAnswer={director.answer} onIgnore={director.letItRing} />}
        {screen.phase === "talking" && screen.call && <CallPanel call={screen.call} questions={screen.size > 0 ? QUESTIONS : WHEN_CLOSED} />}
        {screen.phase === "running" && screen.choice && <Watching choice={screen.choice} answered={screen.answered} cut={screen.cut} onSkip={director.skip} />}
        {screen.phase === "morning" && screen.choice && <Morning choice={screen.choice} onAgain={director.start} />}
      </div>
    </section>
  );
}
