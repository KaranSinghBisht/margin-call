"use client";

import { useSyncExternalStore } from "react";
import { phone } from "../call/phone-audio";
import styles from "./shell.module.css";

/** Everything said out loud is also written on the page, so it works without sound. */
export function SoundSwitch() {
  const muted = useSyncExternalStore(phone.subscribe, phone.isMuted, () => false);
  return (
    <button type="button" className={styles.sound} aria-label="Sound" aria-pressed={!muted} title={muted ? "Turn sound on" : "Turn sound off"} onClick={() => phone.setMuted(!muted)}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        {muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.5a8 8 0 0 1 0 11" />}
      </svg>
    </button>
  );
}
