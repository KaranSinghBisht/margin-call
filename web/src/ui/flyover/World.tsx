"use client";

import { type MouseEvent, useEffect, useRef, useState } from "react";
import { NoWebGL } from "./gl/program";
import { type RunningWorld, runWorld, type Scene } from "./gl/run-world";

interface Props {
  /** Give it a new function to change what is shown. */
  scene: Scene;
  className: string;
  covered?: () => boolean;
  onClick?: (event: MouseEvent<HTMLCanvasElement>) => void;
  onMouseMove?: (event: MouseEvent<HTMLCanvasElement>) => void;
}

const never = () => false;

/** A window onto the little world. Decoration, so it can be missing. */
export function World({ scene, className, covered = never, onClick, onMouseMove }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<RunningWorld | null>(null);
  const first = useRef(scene);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (missing || !canvas.current) return;
    try {
      const running = runWorld(canvas.current, first.current, window.matchMedia("(prefers-reduced-motion: reduce)").matches, covered);
      world.current = running;
      return () => running.stop();
    } catch (error) {
      if (!(error instanceof NoWebGL)) throw error;
      queueMicrotask(() => setMissing(true));
    }
  }, [missing, covered]);

  useEffect(() => {
    first.current = scene;
    world.current?.show(scene);
  }, [scene]);

  return missing ? null : <canvas ref={canvas} className={className} onClick={onClick} onMouseMove={onMouseMove} aria-hidden />;
}
