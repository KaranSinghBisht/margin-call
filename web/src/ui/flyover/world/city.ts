import { LIQUIDATION_TIMES } from "../../night/night-data";
import type { Vec3 } from "../gl/view";
import { type BoxList, rgb } from "./boxes";
import { AMBER } from "./room";
import { mix3, spectrum } from "./spectrum";

/** A city at night around one enormous phone. */

export const CITY_REACH = 150;
const TILE = 6;
const LOT = 20;
/** Nothing is built this close to the phone. */
const PLAZA = 32;
const NIGHT: Vec3 = [0.085, 0.12, 0.33];

const hash = (x: number, z: number) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

const hueAt = (x: number, z: number) => spectrum((x - z) / 210 + 0.42);

interface Building {
  x: number;
  z: number;
  wide: number;
  deep: number;
  tall: number;
  color: Vec3;
}

function buildingOn(i: number, k: number): Building | null {
  const [x, z] = [i * LOT, k * LOT];
  const away = Math.hypot(x, z);
  if (away < PLAZA || away > CITY_REACH * 0.84 || hash(i, k) < 0.16) return null;
  const wanted = 8 + hash(i + 3, k - 7) ** 2 * 34;
  // In front of the phone, only as high as still leaves it in view.
  const tall = x + z > 0 ? Math.min(wanted, (x + z) / 2.3 - 7) : wanted;
  if (tall < 5) return null;
  const [wide, deep] = [9 + Math.round(hash(k, i) * 3), 9 + Math.round(hash(k + 5, i) * 3)];
  return { x: x - wide / 2, z: z - deep / 2, wide, deep, tall, color: mix3([0.2, 0.26, 0.62], hueAt(x, z), 0.28 + hash(i, k + 2) * 0.22) };
}

const LOTS = Array.from({ length: 19 }, (_, index) => index - 9);
const BUILDINGS: readonly Building[] = LOTS.flatMap((i) => LOTS.map((k) => buildingOn(i, k))).filter((one) => one !== null);

interface Pane {
  at: Vec3;
  size: Vec3;
  /** The lowest ones are lit. */
  order: number;
  color: Vec3;
}

function panesOf({ x, z, wide, deep, tall }: Building): Pane[] {
  const panes: Pane[] = [];
  const add = (at: Vec3, size: Vec3) => panes.push({ at, size, order: hash(at[0] * 1.3 + at[1], at[2] * 1.7 - at[1]) * (0.25 + Math.hypot(x, z) / 90), color: mix3(hueAt(x, z), [1, 1, 1], 0.6) });
  for (let y = 2.4; y < tall - 2.4; y += 3.4) {
    for (let across = 1.2; across < wide - 1.6; across += 2.6) add([x + across, y, z + deep], [1.4, 1.8, 0.1]);
    for (let across = 1.2; across < deep - 1.6; across += 2.6) add([x + wide, y, z + across], [0.1, 1.8, 1.4]);
  }
  return panes;
}

const PANES = BUILDINGS.flatMap(panesOf).sort((a, b) => a.order - b.order);

/** One lit window for every wallet that was liquidated that night. */
export const LIT_WINDOWS: readonly Pane[] = PANES.slice(0, LIQUIDATION_TIMES.length);
const DARK_WINDOWS: readonly Pane[] = PANES.slice(LIQUIDATION_TIMES.length);
const UNLIT: Vec3 = [0.05, 0.075, 0.24];

export function buildings(boxes: BoxList): void {
  for (const { x, z, wide, deep, tall, color } of BUILDINGS) {
    boxes.add(x, -8, z, wide, tall + 8, deep, color);
    boxes.add(x + 1, tall, z + 1, wide - 2, 0.8, deep - 2, mix3(color, [1, 1, 1], 0.12));
  }
  for (const { at, size } of DARK_WINDOWS) boxes.add(...at, ...size, UNLIT, 0.6);
  for (const { at, size, color } of LIT_WINDOWS) boxes.add(...at, ...size, color, 1.1);
}

/** It rings, and then it waits, like a real one. */
const CYCLE = 4.2;
const RINGS_FOR = 1.8;
const RINGS = 3;
const SPEED = 40;

export const isRinging = (seconds: number) => seconds % CYCLE < RINGS_FOR;

/** How high the sound lifts the ground here, from 0 to 1. */
function crestAt(away: number, seconds: number): number {
  let crest = 0;
  for (let ring = 0; ring < RINGS; ring++) {
    const front = 8 + ((seconds % CYCLE) - ring * 0.5) * SPEED;
    if (front > 8) crest = Math.max(crest, 1 - Math.abs(away - front) / 7.5);
  }
  return crest * Math.max(0, 1 - away / (CITY_REACH * 0.86));
}

/** Streets that the ringing runs through. */
export function streets(boxes: BoxList, seconds: number): void {
  const amber = rgb(AMBER);
  const span = Math.ceil(CITY_REACH / TILE);
  for (let i = -span; i <= span; i++) {
    for (let k = -span; k <= span; k++) {
      const [x, z] = [i * TILE, k * TILE];
      const away = Math.hypot(x, z);
      if (away > CITY_REACH) continue;
      const crest = crestAt(away, seconds);
      const top = hash(i, k) * 0.7 + crest * 4.2;
      const base = mix3(NIGHT, hueAt(x, z), 0.12 + hash(k, i) * 0.12);
      boxes.add(x - TILE / 2 + 0.2, top - 9, z - TILE / 2 + 0.2, TILE - 0.4, 9, TILE - 0.4, crest > 0 ? mix3(base, amber, crest * 0.9) : base, crest * 0.85);
    }
  }
}
