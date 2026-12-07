import type { Vec3 } from "../gl/view";
import type { BoxList } from "./boxes";

/** Rooms are open on the two sides that face the camera. One unit is about ten centimetres. */
export const ROOM = 27;
const WALL = 15;

export interface Shell {
  floor: string;
  board: string;
  wall: string;
  side: string;
}

export function shell(boxes: BoxList, { floor, board, wall, side }: Shell): void {
  boxes.add(-1, -5, -1, ROOM + 1, 4, ROOM + 1, "#1b2a66");
  boxes.add(-1, -1, -1, ROOM + 1, 1, ROOM + 1, floor);
  for (let z = 2; z < ROOM; z += 4) boxes.add(0, 0, z, ROOM, 0.06, 0.35, board);
  boxes.add(-1, 0, -1, 1, WALL, ROOM + 1, side);
  boxes.add(0, 0, -1, ROOM, WALL, 1, wall);
  boxes.add(0, 0, 0, ROOM, 1, 0.4, board);
  boxes.add(0, 0, 0, 0.4, 1, ROOM, board);
}

/** A phone lying flat, or held up to an ear. Amber is only ever used for a call. */
export const AMBER = "#ffb02e";

export interface PhoneState {
  /** Where it lies, and where the ear is. */
  rest: Vec3;
  ear: Vec3;
  ringing: number;
  /** 0 on the table, 1 at the ear. */
  lifted: number;
  seconds: number;
  /** Makes the waves bolder when the camera is far away. */
  boldness: number;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function phoneAt({ rest, ear, lifted, ringing, seconds }: PhoneState): Vec3 {
  const shake = lifted > 0 ? 0 : ringing * Math.sin(seconds * 70) * 0.18;
  const arc = Math.sin(lifted * Math.PI) * 1.5;
  return [mix(rest[0], ear[0], lifted) + shake, mix(rest[1], ear[1], lifted) + arc, mix(rest[2], ear[2], lifted)];
}

export function phone(boxes: BoxList, state: PhoneState): void {
  const [x, y, z] = phoneAt(state);
  const lit = Math.max(state.ringing, state.lifted > 0 ? 0.8 : 0);
  const [w, h, d] = state.lifted > 0.5 ? [1.4, 3.6, 0.7] : [2.2, 0.5, 3.8];
  boxes.add(x, y, z, w, h, d, "#0c1130");
  if (state.lifted > 0.5) boxes.add(x + w, y + 0.3, z + 0.1, 0.15, h - 0.6, d - 0.2, AMBER, lit);
  else boxes.add(x + 0.2, y + h, z + 0.3, w - 0.4, 0.15, d - 0.6, lit > 0.05 ? AMBER : "#27346e", lit);
  if (state.ringing > 0.05 && state.lifted < 0.1) waves(boxes, [x + w / 2, y + 2, z + d / 2], state);
}

/** Squares that spread out from a ringing phone. */
function waves(boxes: BoxList, [x, y, z]: Vec3, { ringing, seconds, boldness }: PhoneState): void {
  for (let i = 0; i < 3; i++) {
    const age = (seconds * 0.9 + i / 3) % 1;
    const half = 2 + age * (7 + boldness * 3);
    const thick = 0.7 * boldness * (1 - age) * ringing;
    const height = y + age * (6 + boldness * 6);
    boxes.add(x - half, height, z - half, half * 2, thick, thick, AMBER, 1);
    boxes.add(x - half, height, z + half, half * 2, thick, thick, AMBER, 1);
    boxes.add(x - half, height, z - half, thick, thick, half * 2, AMBER, 1);
    boxes.add(x + half, height, z - half, thick, thick, half * 2, AMBER, 1);
  }
}
