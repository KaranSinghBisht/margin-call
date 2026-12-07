"use client";

import { type MouseEvent, useCallback, useEffect, useRef } from "react";
import { cityScene, isCityPhone } from "../flyover/scenes";
import { World } from "../flyover/World";
import { paintRift } from "../rift/paint-rift";
import { linear, tween } from "./motion";
import { LIQUIDATION_TIMES } from "./night-data";
import styles from "./night.module.css";

const TEAR_MS = 1300;
/** By then the flyover has torn this screen away. */
const SCREENS_SEEN = 0.75;

interface Props {
  /** True once the replay has started. The city tears open onto it. */
  gone: boolean;
  onPickUp: () => void;
}

function tearOpen(root: HTMLElement, canvas: HTMLCanvasElement, signal: AbortSignal): void {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const [width, height] = [root.clientWidth, root.clientHeight];
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext("2d");
  context?.setTransform(ratio, 0, 0, ratio, 0, 0);
  root.dataset.state = "tearing";
  const size = { width, height, cell: width < 720 ? 10 : 14 };
  void tween(0, 1, TEAR_MS, linear, signal, (progress) => {
    if (progress >= 0.5) root.dataset.state = "torn";
    if (context) paintRift(context, size, progress, performance.now() / 1000);
  });
}

/** A city at night with one enormous phone in it, ringing. */
export function Opening({ gone, onPickUp }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const rift = useRef<HTMLCanvasElement>(null);
  const covered = useCallback(() => root.current?.dataset.state === "torn" || window.scrollY > window.innerHeight * SCREENS_SEEN, []);

  useEffect(() => {
    if (!root.current || !rift.current) return;
    if (!gone || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.current.dataset.state = gone ? "torn" : "whole";
      return;
    }
    const tearing = new AbortController();
    tearOpen(root.current, rift.current, tearing.signal);
    return () => tearing.abort();
  }, [gone]);

  const isPhone = ({ nativeEvent, currentTarget }: MouseEvent<HTMLCanvasElement>) => {
    const { clientWidth, clientHeight } = currentTarget;
    return isCityPhone([nativeEvent.offsetX / clientWidth, nativeEvent.offsetY / clientHeight], performance.now() / 1000, clientWidth / clientHeight);
  };

  return (
    <div ref={root} className={styles.opening} data-state="whole">
      <World
        scene={cityScene}
        className={styles.city}
        covered={covered}
        onClick={(event) => isPhone(event) && onPickUp()}
        onMouseMove={(event) => event.currentTarget.style.setProperty("cursor", isPhone(event) ? "pointer" : "auto")}
      />
      <div className={styles.cityShade} aria-hidden />
      <p className={styles.legend}>Each lit window is one of {LIQUIDATION_TIMES.length} wallets liquidated the night SOL crashed. Source: Phoenix&rsquo;s on-chain records.</p>
      <canvas ref={rift} className={styles.tear} aria-hidden />
    </div>
  );
}
