"use client";

import { useEffect, useRef } from "react";
import { NoWebGL } from "../flyover/gl/program";
import { runGradient } from "./run-gradient";
import styles from "./gradient.module.css";

/** Solana's colours in dots, drifting up from the bottom of whatever it sits in. Decoration, so it can be missing. */
export function Gradient() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    try {
      return runGradient(canvas.current, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (error) {
      if (!(error instanceof NoWebGL)) throw error;
    }
  }, []);
  return <canvas ref={canvas} className={styles.gradient} aria-hidden />;
}
