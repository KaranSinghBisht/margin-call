import type { Vec3 } from "../gl/view";
import type { BoxList } from "./boxes";
import { mix3, spectrum } from "./spectrum";

const TILE = 9;
const GAP = 0.35;
const NIGHT: Vec3 = [0.085, 0.12, 0.33];
const DAY: Vec3 = [0.66, 0.83, 0.96];
/** The land turns from violet to green along the way. */
const [WEST, EAST] = [-40, 150];

const hash = (x: number, z: number) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export interface Clearing {
  x: number;
  z: number;
  width: number;
  depth: number;
}

const nearness = (x: number, z: number, { x: cx, z: cz, width, depth }: Clearing) =>
  Math.max(cx - x - TILE, x - cx - width, cz - z - TILE, z - cz - depth, 0);

/**
 * Tiles that rise and settle as the camera passes over. They stay low next to anything that stands on them, and sink away from the
 * market while it falls.
 */
export function ground(boxes: BoxList, target: Vec3, reach: number, travel: number, clearings: readonly Clearing[], day = false): void {
  const base = day ? DAY : NIGHT;
  const span = Math.ceil(reach / TILE);
  const [cx, cz] = [Math.round(target[0] / TILE), Math.round(target[2] / TILE)];
  for (let i = cx - span; i <= cx + span; i++) {
    for (let k = cz - span; k <= cz + span; k++) {
      const [x, z] = [i * TILE, k * TILE];
      if (Math.hypot(x - target[0], z - target[2]) > reach) continue;
      const room = Math.min(...clearings.map((clearing) => nearness(x, z, clearing)));
      const free = Math.min(1, room / 26);
      const wave = Math.sin(i * 0.9 + travel * 9) * Math.cos(k * 0.8 - travel * 7) + hash(i, k) * 0.9 - 0.35;
      const top = -6 + Math.max(0, wave) * 9 * free;
      const hue = spectrum((x + z * 0.4 - WEST) / (EAST - WEST));
      const raised = Math.max(0, wave) * free;
      boxes.add(x + GAP, top - 12, z + GAP, TILE - GAP * 2, 12, TILE - GAP * 2, mix3(base, hue, 0.1 + hash(k, i) * 0.1 + raised * 0.16));
      if (hash(i + 9, k - 4) > 0.9) boxes.add(x + 3.4, top, z + 3.4, 2.2, 0.2, 2.2, hue, 1);
    }
  }
}
