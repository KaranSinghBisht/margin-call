import { useEffect, useRef } from "react";
import type { Spoken } from "@/server/call/talk";
import { forTheEye } from "../call/caption";
import styles from "./talking.module.css";

const isKey = (text: string) => /^[\d*#]$/.test(text);

/** The call on their real phone, as it happens. */
export function Talking({ lines, over }: { lines: readonly Spoken[]; over: boolean }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // In braces: newer browsers return something here, and React would take it for a clean-up.
    end.current?.parentElement?.scrollTo({ top: end.current.offsetTop });
  }, [lines.length]);
  return (
    <>
      <h2 className={styles.title} data-over={over}>
        {over ? "The call is over" : "On your phone now"}
      </h2>
      <ol className={styles.lines} aria-live="polite">
        {lines.map(({ from, text }, index) => (
          <li key={index} ref={index === lines.length - 1 ? end : undefined} data-from={from}>
            <span className="visually-hidden">{from === "it" ? "Margin Call: " : isKey(text) ? "You pressed " : "You: "}</span>
            {from === "you" && isKey(text) ? <kbd>{text}</kbd> : forTheEye(text)}
          </li>
        ))}
      </ol>
    </>
  );
}
