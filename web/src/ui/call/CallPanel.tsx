import { useEffect, useSyncExternalStore } from "react";
import { forTheEye } from "./caption";
import type { CallView, Conversation } from "./conversation";
import { Handset } from "./Handset";
import { SpeakOrType } from "./SpeakOrType";
import styles from "./call.module.css";

interface Props {
  call: Conversation;
  questions: readonly string[];
  /** What it's drawn on. `sky` follows the sky around it. */
  tone?: "night" | "day" | "sky";
  /** Offers to speak or type next to the keys too, like on a real phone. */
  alwaysListen?: boolean;
}

interface KeyChoice {
  key: string;
  label: string;
}

const RING_KEYS: readonly KeyChoice[] = [
  { key: "1", label: "Cut it in half" },
  { key: "2", label: "Close it" },
  { key: "3", label: "Hold" },
];
const CONFIRM_KEYS: readonly KeyChoice[] = [
  { key: "1", label: "Yes, do it" },
  { key: "2", label: "No" },
];

function keysFor(view: CallView): readonly KeyChoice[] {
  if (view.status === "working") return [];
  if (view.confirming) return CONFIRM_KEYS;
  return view.mode === "ring" ? RING_KEYS : [];
}

/** Lets the number keys on a keyboard work like the keys on a phone. */
function useNumberKeys(call: Conversation): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return;
      if (/^[0-9]$/.test(event.key)) call.press(event.key);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [call]);
}

export function CallPanel({ call, questions, tone = "night", alwaysListen = false }: Props) {
  const view = useSyncExternalStore(call.subscribe, call.getView, call.getView);
  useNumberKeys(call);
  const keys = keysFor(view);
  return (
    <div className={styles.panel} data-tone={tone} role="group" aria-label="Phone call">
      {view.heard && <p className={styles.heard}>You: {view.heard}</p>}
      <p className={`voice ${styles.caption}`} data-long={view.status === "listening" && view.confirming !== null} aria-live="polite">
        {forTheEye(view.status === "listening" && view.confirming ? view.confirming : view.caption)}
      </p>
      {keys.length > 0 && (
        <div className={styles.controls}>
          {keys.map(({ key, label }) => (
            <button key={key} type="button" className={styles.control} data-kind="key" onClick={() => call.press(key)}>
              <span className={styles.disc}>{key}</span>
              {label}
            </button>
          ))}
        </div>
      )}
      {(keys.length === 0 || alwaysListen) && view.status !== "working" && <SpeakOrType call={call} questions={keys.length ? [] : questions} hint={view.confirming ? "Or say “confirm”" : undefined} />}
      <button type="button" className={styles.control} data-kind="hang-up" onClick={call.hangUp}>
        <span className={styles.disc}>
          <Handset down />
        </span>
        Hang up
      </button>
    </div>
  );
}
