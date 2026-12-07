/** What the scroll position means: where the camera is, and how far each part of the story has got. */

import { NIGHT_START } from "../night/night-data";
import { CALL_AT } from "../night/replay";
import type { Framing, Vec3 } from "./gl/view";
import { chartHead } from "./world/market";

export type BeatName = "position" | "sleep" | "code" | "game" | "crash" | "ring" | "gamer" | "coder" | "sleeper";

interface Beat {
  name: BeatName;
  /** The share of the scroll during which the camera rests here. */
  from: number;
  to: number;
  /** What to look at, and how many units have to fit to each side and above. */
  look: Vec3;
  wide: number;
  tall: number;
}

export const ROOMS = { sleeper: [0, 0, 0], coder: [46, 0, 0], gamer: [92, 0, 0] } as const satisfies Record<string, Vec3>;
export const STACK: Vec3 = [-21, 0, 8];

export const BEATS: readonly Beat[] = [
  { name: "position", from: 0, to: 0.09, look: [-16, 7, 11], wide: 22, tall: 24 },
  { name: "sleep", from: 0.13, to: 0.19, look: [12, 5, 12], wide: 25, tall: 23 },
  { name: "code", from: 0.235, to: 0.285, look: [58, 6, 12], wide: 25, tall: 23 },
  { name: "game", from: 0.33, to: 0.38, look: [101, 6.6, 13], wide: 21.5, tall: 19.5 },
  { name: "crash", from: 0.43, to: 0.545, look: [0, 0, 0], wide: 40, tall: 36 },
  { name: "ring", from: 0.59, to: 0.64, look: [54, 2, 2], wide: 60, tall: 52 },
  { name: "gamer", from: 0.69, to: 0.755, look: [106, 7, 13], wide: 22, tall: 20 },
  { name: "coder", from: 0.805, to: 0.865, look: [60, 8, 11], wide: 22, tall: 20 },
  { name: "sleeper", from: 0.915, to: 1, look: [0, 7, 12], wide: 30, tall: 25 },
];

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** 0 before `from`, 1 after `to`. */
export const between = (at: number, from: number, to: number) => clamp((at - from) / (to - from));

export const beat = (name: BeatName): Beat => BEATS.find((one) => one.name === name) as Beat;

/** How far into a beat the scroll is. Below 0 and above 1 mean it isn't there yet, or has left. */
export const within = (name: BeatName, at: number) => (at - beat(name).from) / (beat(name).to - beat(name).from);

export function clockAt(at: number): number {
  const { from, to } = beat("crash");
  return mix(NIGHT_START, CALL_AT.t, between(at, from - 0.03, to + 0.02));
}

const lookOf = (one: Beat, at: number): Vec3 => {
  if (one.name !== "crash") return one.look;
  const [x, y, z] = chartHead(clockAt(at));
  return [x - 4, y * 0.6, z + 8];
};

/** A wide screen keeps its left side for words, a tall one its lower part. */
export function spanOf({ wide, tall }: Pick<Beat, "wide" | "tall">, aspect: number): number {
  return aspect > 1 ? Math.max(tall, wide / (aspect * 0.58)) : Math.max(tall / 0.62, wide / (aspect * 0.96));
}

export const shiftOf = (aspect: number): readonly [number, number] => (aspect > 1 ? [0.36, -0.02] : [0, 0.3]);

export function framingAt(at: number, aspect: number): Framing {
  const shift = shiftOf(aspect);
  const next = BEATS.findIndex((one) => at < one.from);
  const current = BEATS[next === -1 ? BEATS.length - 1 : Math.max(0, next - 1)];
  const a = lookOf(current, at);
  if (at <= current.to || next === -1) return { target: a, span: spanOf(current, aspect), shift };
  const following = BEATS[next];
  const t = ease(between(at, current.to, following.from));
  const b = lookOf(following, at);
  const away = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const climb = Math.sin(t * Math.PI) * Math.min(14, away * 0.14);
  return {
    target: [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)],
    span: mix(spanOf(current, aspect), spanOf(following, aspect), t) + climb,
    shift,
  };
}

/** The beat whose words are on screen, or null while the camera is travelling. */
export function speaking(at: number): BeatName | null {
  const margin = 0.016;
  return BEATS.find((one) => at >= one.from - margin && at <= one.to + margin)?.name ?? null;
}
