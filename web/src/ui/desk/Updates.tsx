"use client";

import { useState } from "react";
import { LEAST_HOURS, MOST_HOURS } from "@/core/updates";
import type { LineSettings } from "@/server/line/lines";
import { saveSettings } from "../phone/api";
import phoneStyles from "../phone/phone.module.css";
import { myTimeZone } from "../phone/timeZone";
import styles from "./desk.module.css";

interface Props {
  settings: LineSettings;
  busy: boolean;
  change: (task: () => Promise<unknown>) => void;
}

const every = (hours: number) => (hours === 1 ? "every hour" : `every ${hours} hours`);

/** A call every few hours during the day. The same can be said on the phone: "Call me every two hours." */
export function Updates({ settings, busy, change }: Props) {
  const saved = settings.updates ?? null;
  const [typed, setTyped] = useState(String(saved?.everyHours ?? 2));
  const hours = Number(typed);
  const valid = Number.isInteger(hours) && hours >= LEAST_HOURS && hours <= MOST_HOURS;
  return (
    <div className={phoneStyles.form}>
      <label className={phoneStyles.inline}>
        Call me every
        <input type="number" min={LEAST_HOURS} max={MOST_HOURS} step={1} value={typed} onChange={(event) => setTyped(event.target.value)} />
        hours with an update
      </label>
      <p>
        {saved
          ? `It calls ${every(saved.everyHours)} between 8 AM and 11 PM, ${saved.timeZone.replace(/_/g, " ")} time.`
          : "It says what your account gained or lost since last time. Only between 8 AM and 11 PM, and each call uses your free minutes."}
      </p>
      <div className={phoneStyles.actions}>
        <button type="button" className={styles.main} disabled={busy || !valid || saved?.everyHours === hours} onClick={() => change(() => saveSettings({ updates: { everyHours: hours, timeZone: myTimeZone() } }))}>
          {saved ? "Change how often" : "Start updates"}
        </button>
        {saved && (
          <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => change(() => saveSettings({ updates: null }))}>
            Stop updates
          </button>
        )}
      </div>
    </div>
  );
}
