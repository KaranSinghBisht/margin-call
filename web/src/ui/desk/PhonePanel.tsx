"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import type { DeskView } from "@/server/app/desk";
import { CallPanel } from "../call/CallPanel";
import { Handset } from "../call/Handset";
import { Ringing } from "../call/Ringing";
import callStyles from "../call/call.module.css";
import { ringMe } from "../phone/api";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { ringsByPhone } from "./ringer";
import type { BrowserLine } from "./useLine";
import styles from "./stage.module.css";

/** Things to say that fit what they have. The first ones are the surprising ones. */
function ideas({ facts: { positions } }: DeskView): string[] {
  const [nearest] = positions;
  if (!nearest) return ["Buy 10 SOL", "Put $200 on bitcoin at 5x", "What’s ether at?"];
  return [`Buy 2 more ${nearest.symbol}`, "Call me when my account doubles", `What if ${nearest.symbol} drops 10%?`, "Close half of it"];
}

function useOnScreen(place: RefObject<HTMLElement | null>): boolean {
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    if (!place.current) return;
    const watching = new IntersectionObserver(([entry]) => setOnScreen(entry.intersectionRatio > 0.4), { threshold: [0, 0.4, 0.5] });
    watching.observe(place.current);
    return () => watching.disconnect();
  }, [place]);
  return onScreen;
}

/** The phone next to the hills. If it rings while it's out of sight, it comes to where you are. */
export function PhonePanel({ view, line }: { view: DeskView; line: BrowserLine }) {
  const place = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(place);
  const answer = () => {
    line.answer();
    if (!onScreen) place.current?.scrollIntoView({ block: "center" });
  };
  return (
    <div ref={place} className={styles.place} data-floating={line.state.phase === "ringing" && !onScreen}>
      <Phone view={view} line={{ ...line, answer }} />
    </div>
  );
}

function Phone({ view, line }: { view: DeskView; line: BrowserLine }) {
  const { state, answer, ignore, dial } = line;
  if (state.phase === "ringing") {
    return (
      <div className={styles.phone} data-ringing>
        <Ringing onAnswer={answer} onIgnore={ignore} tone="day" />
      </div>
    );
  }
  if (state.phase === "talking") {
    return (
      <div className={styles.phone}>
        <CallPanel call={state.call} questions={ideas(view)} alwaysListen />
      </div>
    );
  }
  if (view.onThePhone && view.line) {
    return (
      <div className={styles.phone} data-ringing>
        <h2 className="voice">It’s calling {view.line.phone}.</h2>
        <p className={styles.note}>Pick up. What you say there shows up here.</p>
      </div>
    );
  }
  return <Resting view={view} dialling={state.phase === "dialling"} dial={dial} />;
}

function Resting({ view, dialling, dial }: { view: DeskView; dialling: boolean; dial: BrowserLine["dial"] }) {
  return (
    <div className={styles.phone}>
      <h2 className="voice">Call it. Ask, or tell it what to do.</h2>
      <div className={callStyles.panel}>
        <button type="button" className={callStyles.control} data-kind="answer" onClick={() => dial()} disabled={dialling}>
          <span className={callStyles.disc}>
            <Handset />
          </span>
          {dialling ? "Ringing" : "Call from here"}
        </button>
        <div className={callStyles.ask}>
          <ul className={callStyles.questions}>
            {ideas(view).map((words) => (
              <li key={words}>
                <button type="button" onClick={() => dial(words)} disabled={dialling}>
                  {words}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {ringsByPhone(view) ? <OnYourPhone phone={view.line!.phone} /> : <p className={styles.note}>When a position gets too close, this page rings. Connect your phone below and that rings instead, also when this page is closed.</p>}
    </div>
  );
}

function OnYourPhone({ phone }: { phone: string }) {
  const [ringing, setRinging] = useState(false);
  const { busy, problem, run } = useTask();
  const ring = () =>
    run(async () => {
      await ringMe(false);
      setRinging(true);
    });
  return (
    <div className={styles.note}>
      <p>When a position gets too close, it rings {phone}.</p>
      <button type="button" className={styles.plain} onClick={ring} disabled={busy}>
        {ringing ? "It should ring in a few seconds" : "Ring my phone now"}
      </button>
      <Problem text={problem} />
    </div>
  );
}
