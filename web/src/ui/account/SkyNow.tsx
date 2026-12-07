"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { Header } from "../shell/Header";
import { quietAreaOf } from "../sky/projection";
import { paintSkyNow } from "./paint-now";
import styles from "./account.module.css";

const REPAINT_MS = 60_000;
/** Heights of the sun at which dark text reads better: first low in the sky, then high up. */
const DAWN_SUN = -8;
const DAYLIGHT_SUN = 3;

/** The sky as it is right now where you are, with the header on it. */
export function SkyNow({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const paint = () => {
      if (!canvas.current) return;
      const view = { width: element.clientWidth, height: element.clientHeight };
      const sun = paintSkyNow(canvas.current, view, new Date(), quietAreaOf(element.querySelector("[data-words]"), element));
      element.dataset.dawn = String(sun > DAWN_SUN);
      element.dataset.daylight = String(sun > DAYLIGHT_SUN);
    };
    const observer = new ResizeObserver(paint);
    observer.observe(element);
    const words = element.querySelector("[data-words]");
    if (words) observer.observe(words);
    const timer = setInterval(paint, REPAINT_MS);
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, []);

  return (
    <div ref={root} className={styles.sky}>
      <canvas ref={canvas} className={styles.canvas} aria-hidden />
      <Header />
      {children}
    </div>
  );
}
