"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import { PLAY_ACT_LINE_PCT } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { CallPanel } from "../call/CallPanel";
import { Handset } from "../call/Handset";
import { Ringing } from "../call/Ringing";
import callStyles from "../call/call.module.css";
import { ringMe } from "../phone/api";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { CALL_LINE_PCT, ringsByPhone } from "./ringer";
import { Talking } from "./Talking";
import type { BrowserLine } from "./useLine";
import styles from "./stage.module.css";

/** Things to say that fit what they have. The first ones are the surprising ones. */
function ideas({ facts: { positions }, bets, ladder, soon }: DeskView): string[] {
  const [nearest] = positions;
  const level = ladder.find((quote) => !quote.down && quote.symbol === (nearest?.symbol ?? "SOL"));
  const hour = soon.find((quote) => quote.symbol === (nearest?.symbol ?? "SOL"));
  const odds = [
    ...(hour ? [`What are the odds ${hour.symbol} goes up in the next hour?`] : []),
    ...(level ? [`What are the odds ${level.symbol} hits ${level.level.toLocaleString("en-US")}?`] : []),
  ];
  if (!nearest) return ["Buy 10 SOL", "Put $200 on bitcoin at 5x", ...odds, "What is leverage?"];
  return [bets.length ? "How are my bets doing?" : `Insure my ${nearest.symbol} ${nearest.side}`, ...odds, "Why could I get liquidated?", "Call me when my account doubles", `Close half my ${nearest.symbol}`];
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
      <div className={`notched ${styles.phone}`} data-ringing>
        <Ringing onAnswer={answer} onIgnore={ignore} tone="day" />
      </div>
    );
  }
  if (state.phase === "talking") {
    return (
      <div className={`notched ${styles.phone}`}>
        <CallPanel call={state.call} questions={ideas(view)} alwaysListen />
      </div>
    );
  }
  if (view.talk && view.line) {
    return (
      <div className={`notched ${styles.phone}`}>
        <Talking lines={view.talk} over={!view.onThePhone} />
      </div>
    );
  }
  if (view.onThePhone && view.line) {
    return (
      <div className={`notched ${styles.phone}`} data-ringing>
        <h2 className="voice">It’s calling {view.line.phone}.</h2>
        <p className={styles.note}>Pick up. The call shows up here while you talk.</p>
      </div>
    );
  }
  return <Resting view={view} dialling={state.phase === "dialling"} dial={dial} />;
}

function Resting({ view, dialling, dial }: { view: DeskView; dialling: boolean; dial: BrowserLine["dial"] }) {
  return (
    <div className={`notched ${styles.phone} ${styles.resting}`}>
      <button type="button" className={`notched ${styles.dial}`} onClick={() => dial()} disabled={dialling}>
        <Handset />
        {dialling ? "Ringing" : "Call Margin Call"}
      </button>
      <div className={callStyles.panel}>
        <ul className={callStyles.questions} aria-label="Things to say">
          {ideas(view).map((words) => (
            <li key={words}>
              <button type="button" onClick={() => dial(words)} disabled={dialling}>
                {words}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Rules view={view} />
      {ringsByPhone(view) ? (
        <OnYourPhone />
      ) : (
        <p className={styles.note}>
          <a href="#phone">Connect your phone</a> and it rings there{view.watcherAt ? ", also with this page closed." : " while this page is open. Our watcher isn’t running right now."}
        </p>
      )}
    </div>
  );
}

/** What happens by itself, in the order it would. */
function Rules({ view }: { view: DeskView }) {
  return (
    <ol className={`figures ${styles.rules}`} aria-label="When a position gets close to liquidation">
      <li>
        <b>{view.line?.settings.callLinePct ?? CALL_LINE_PCT}%</b>
        from liquidation, it rings {ringsByPhone(view) ? view.line!.phone : "this page"}
      </li>
      <li>
        <b>{PLAY_ACT_LINE_PCT}%</b>
        away, it cuts the position in half by itself, unless you said hold
      </li>
    </ol>
  );
}

function OnYourPhone() {
  const [ringing, setRinging] = useState(false);
  const { busy, problem, run } = useTask();
  const ring = () =>
    run(async () => {
      await ringMe(false);
      setRinging(true);
    });
  return (
    <div className={styles.note}>
      <button type="button" className={styles.plain} onClick={ring} disabled={busy}>
        {ringing ? "It should ring in a few seconds" : "Ring my phone now"}
      </button>
      <Problem text={problem} />
    </div>
  );
}
