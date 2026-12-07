"use client";

import { useSyncExternalStore } from "react";
import { SPEAKER, SPEAKER_OFF } from "../brand/glyphs";
import { Pixels } from "../brand/Pixels";
import { phone } from "../call/phone-audio";
import styles from "./shell.module.css";

/** Everything said out loud is also written on the page, so it works without sound. */
export function SoundSwitch() {
  const muted = useSyncExternalStore(phone.subscribe, phone.isMuted, () => false);
  return (
    <button type="button" className={styles.sound} aria-label="Sound" aria-pressed={!muted} title={muted ? "Turn sound on" : "Turn sound off"} onClick={() => phone.setMuted(!muted)}>
      <Pixels glyph={muted ? SPEAKER_OFF : SPEAKER} />
    </button>
  );
}
