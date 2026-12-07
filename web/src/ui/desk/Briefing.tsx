"use client";

import { useState } from "react";
import type { LineSettings } from "@/server/line/lines";
import { ringMe, saveSettings } from "../phone/api";
import { myTimeZone } from "../phone/timeZone";
import phoneStyles from "../phone/phone.module.css";
import styles from "./desk.module.css";

const DAY_MINUTES = 24 * 60;
const pad = (value: number) => String(value).padStart(2, "0");
const toClock = (minute: number) => `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;

function toMinute(clock: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(clock);
  const minute = match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  return minute >= 0 && minute < DAY_MINUTES ? minute : null;
}

interface Props {
  settings: LineSettings;
  busy: boolean;
  change: (task: () => Promise<unknown>) => void;
}

/** A call every day at a set time: balance, positions, bets. Or one right now, for trying it. */
export function Briefing({ settings, busy, change }: Props) {
  const saved = settings.briefing ?? null;
  const [clock, setClock] = useState(saved ? toClock(saved.minute) : "08:00");
  const minute = toMinute(clock);
  const timeZone = myTimeZone();
  return (
    <div className={phoneStyles.form}>
      <label className={phoneStyles.inline}>
        Call me every day at
        <input type="time" className={phoneStyles.time} value={clock} onChange={(event) => setClock(event.target.value)} />
        with a briefing
      </label>
      <p>{saved ? `Briefings come at ${toClock(saved.minute)}, ${saved.timeZone.replace(/_/g, " ")} time.` : "It tells you your balance, your positions and your bets, then takes questions."}</p>
      <div className={phoneStyles.actions}>
        <button
          type="button"
          className={styles.main}
          disabled={busy || minute === null || saved?.minute === minute}
          onClick={() => minute !== null && change(() => saveSettings({ briefing: { minute, timeZone } }))}
        >
          {saved ? "Change the time" : "Start briefings"}
        </button>
        {saved && (
          <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => change(() => saveSettings({ briefing: null }))}>
            Stop briefings
          </button>
        )}
        <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => change(() => ringMe(false, true))}>
          Brief me now
        </button>
      </div>
    </div>
  );
}
