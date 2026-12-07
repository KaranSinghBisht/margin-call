import { type Framing, toScreen, type Vec3 } from "../gl/view";
import type { BoxList } from "./boxes";
import { AMBER } from "./room";

const WIDE = 26;
const TALL = 48;
const DEEP = 4.4;
const [LEFT, BACK] = [-WIDE / 2, -DEEP / 2];
const FACE = BACK + DEEP;
/** One pixel of the picture on its screen. */
const DOT = 1.5;

const BODY = "#1b2766";
const INK = "#1a1440";

const HANDSET = ["..##.......", ".####......", ".####......", ".####......", "..##.......", "..###......", "...###.....", "....####.##", ".....######", "......#####", ".......###."];
const BUTTON = [".###.", "#####", "#####", "#####", ".###."];

/** Draws rows of `#` on the screen, from the top left corner. */
function stamp(boxes: BoxList, rows: readonly string[], left: number, top: number, dot: number, color: string, glow: number): void {
  rows.forEach((row, line) => {
    for (const run of row.matchAll(/#+/g)) boxes.add(LEFT + left + run.index * dot, top - (line + 1) * dot, FACE + 0.3, run[0].length * dot, dot, 0.25, color, glow);
  });
}

/** Stands in the middle of the city with someone calling. */
export function bigPhone(boxes: BoxList, ringing: boolean, seconds: number): void {
  const shake = ringing ? [0, 0.5, 0, -0.5][Math.floor(seconds * 22) % 4] : 0;
  const lit = ringing ? 1.12 : 0.92;
  boxes.add(LEFT - 4, -6, BACK - 4, WIDE + 8, 7.4, DEEP + 8, "#2c3b92");
  boxes.add(LEFT - 2.4, 1.4, BACK - 2.4, WIDE + 4.8, 1, DEEP + 4.8, "#4d63cf", 0.25);
  boxes.from([shake, 2.4, 0], () => {
    boxes.add(LEFT + 1.2, 0, BACK, WIDE - 2.4, TALL, DEEP, BODY);
    boxes.add(LEFT, 1.2, BACK, WIDE, TALL - 2.4, DEEP, BODY);
    boxes.add(LEFT + WIDE, 30, BACK + 1.4, 0.5, 6, 1.6, "#4d63cf");
    boxes.add(LEFT + 1.8, 2, FACE, WIDE - 3.6, TALL - 4, 0.25, AMBER, lit);
    boxes.add(LEFT + WIDE / 2 - 3.4, TALL - 4.6, FACE + 0.3, 6.8, 1.3, 0.25, BODY, 1);
    stamp(boxes, HANDSET, (WIDE - 11 * DOT) / 2, TALL - 8.4, DOT, INK, 1);
    stamp(boxes, BUTTON, 4, 12, 1.3, "#e0334a", 1);
    stamp(boxes, BUTTON, WIDE - 4 - 5 * 1.3, 12, 1.3, "#12a866", 1);
  });
}

/** True if a point on the picture, as a share of its width and height, lies on the phone. */
export function isOnPhone([x, y]: readonly [number, number], framing: Framing, aspect: number): boolean {
  const corners: Vec3[] = [LEFT, LEFT + WIDE].flatMap((cx) => [2.4, 2.4 + TALL].map((cy): Vec3 => [cx, cy, FACE]));
  const places = corners.map((corner) => toScreen(corner, framing, aspect));
  const [across, down] = [places.map((place) => place[0]), places.map((place) => place[1])];
  return x >= Math.min(...across) && x <= Math.max(...across) && y >= Math.min(...down) && y <= Math.max(...down);
}
