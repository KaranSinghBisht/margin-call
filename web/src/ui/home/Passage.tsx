"use client";

import type { ReactNode } from "react";
import { Flyover } from "../flyover/Flyover";
import styles from "./home.module.css";

/** Keeps the first screen in place while it tears open. Anything focused in it brings it back into view. */
export function Passage({ children }: { children: ReactNode }) {
  return (
    <div className={styles.passage}>
      <div className={styles.pinned} onFocus={(event) => event.target.matches(":focus-visible") && window.scrollTo({ top: 0, behavior: "instant" })}>
        {children}
      </div>
      <Flyover />
    </div>
  );
}
