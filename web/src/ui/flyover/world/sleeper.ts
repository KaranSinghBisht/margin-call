import type { Light } from "../gl/renderer";
import type { Vec3 } from "../gl/view";
import type { BoxList } from "./boxes";
import { phone, type PhoneState, ROOM, shell } from "./room";

const SKIN = "#c98a62";
const HAIR = "#1d1430";
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const SLEEPER_PHONE: { rest: Vec3; ear: Vec3 } = { rest: [3.2, 5.2, 19.6], ear: [7.2, 9.6, 13] };

export interface SleeperState {
  phone: PhoneState;
  /** 1 with the bedside lamp on, 0 in the dark. */
  lamp: number;
  /** 1 sitting up, 0 asleep. Left out, picking up the phone is what wakes them. */
  awake?: number;
  day?: boolean;
}

export function sleeperRoom(boxes: BoxList, { phone: call, lamp, awake = call.lifted, day = false }: SleeperState): void {
  shell(boxes, { floor: "#5a4a8f", board: "#443674", wall: "#4d5bb0", side: "#3f4b9a" });
  boxes.add(8, 0.02, 16, 17, 0.3, 9, "#7d6bd0");
  boxes.add(9, 0.3, 17, 15, 0.1, 7, "#9384dd");
  furniture(boxes, lamp);
  view(boxes, day);
  bed(boxes);
  person(boxes, awake, call.seconds);
  phone(boxes, call);
}

function furniture(boxes: BoxList, lamp: number): void {
  boxes.add(0.5, 0, 18, 6, 5, 6, "#8a5a3c");
  boxes.add(6.5, 1, 18.6, 0.2, 1.6, 4.8, "#6b4430");
  boxes.add(6.5, 3, 18.6, 0.2, 1.6, 4.8, "#6b4430");
  boxes.add(1.2, 5, 22, 1.2, 2.4, 1.2, "#d7cdf5");
  boxes.add(0.4, 7.2, 21.2, 2.8, 2.6, 2.8, "#ffe3a6", lamp);
  boxes.add(15.7, 5.6, 0.5, 0.5, 6.8, 0.3, "#c9d4ff");
  boxes.add(9.6, 4.4, 0.3, 1.6, 9.4, 0.8, "#8f7fe0");
  boxes.add(20.8, 4.4, 0.3, 1.6, 9.4, 0.8, "#8f7fe0");
  // Slippers.
  boxes.add(12, 0.4, 18.6, 2.4, 0.8, 1.1, "#e8718d");
  boxes.add(12.4, 0.4, 20.4, 2.4, 0.8, 1.1, "#e8718d");
}

/** A window with the moon or the sun in it. */
function view(boxes: BoxList, day: boolean): void {
  boxes.add(11, 5, 0, 10, 8, 0.3, "#c9d4ff");
  boxes.add(11.6, 5.6, 0.2, 8.8, 6.8, 0.3, day ? "#bfe6ff" : "#0b1845", 1);
  boxes.add(17, 9.4, 0.4, 2, 2, 0.3, "#fff6d8", 1.1);
  if (day) for (const [x, y, wide] of [[12.2, 8.6, 3], [13, 9.2, 1.6], [17, 6.8, 2.6]]) boxes.add(x, y, 0.4, wide, 0.7, 0.3, "#ffffff", 1);
  else for (const [x, y] of [[12.6, 10.8], [14.4, 8], [13, 6.6], [18.8, 7]]) boxes.add(x, y, 0.4, 0.4, 0.4, 0.3, "#dfe6ff", 1);
}

function bed(boxes: BoxList): void {
  boxes.add(0, 0, 4.4, 1.2, 8, 12.2, "#8a5a3c");
  boxes.add(1.2, 0, 5, 20.6, 2.4, 11, "#744a33");
  boxes.add(1.2, 2.4, 5.4, 20.2, 2, 10.2, "#e9ecff");
  boxes.add(1.8, 4.4, 7.4, 4, 1.2, 6.4, "#ffffff");
}

function person(boxes: BoxList, awake: number, seconds: number): void {
  const breath = (1 - awake) * (Math.sin(seconds * 1.7) * 0.25 + 0.25);
  const up = Math.min(1, awake * 1.4);
  const edge = mix(6.6, 9.4, up);
  boxes.add(edge, 4.2, 5, 21.8 - edge, 1.5, 11, "#3f7de0");
  boxes.add(edge, 5.6, 5, 1.4, 0.3, 11, "#9cc3ff");
  boxes.add(edge + 0.6, 5.7, 7.6, 19.6 - edge, 1.3 + breath, 6, "#4b8bf0");
  boxes.add(mix(5.4, 5.6, up), mix(4.6, 4.4, up), 8.2, mix(4, 3, up), mix(1.8, 5.8, up), 5, "#f1f3ff");
  const [x, y, z] = [mix(2.6, 5.6, up), mix(5.5, 10.3, up), 9];
  boxes.add(x, y, z, 3.2, 3, 3.2, SKIN);
  boxes.add(x - 0.4, y + mix(0, 1.2, up), z - 0.3, mix(1.6, 3.3, up), mix(3.2, 2.2, up), 3.8, HAIR);
  if (up > 0.5) {
    boxes.add(6.4, 7.6, 13, 1.6, 2.4, 1.4, "#f1f3ff");
    boxes.add(7, 9, 13.2, 1.3, 1.6, 1.3, SKIN);
  }
}

export function sleeperLights({ lamp, phone: { ringing, lifted } }: SleeperState): Light[] {
  return [
    { at: [4, 10, 24], reach: 30, color: [1.15 * lamp, 0.8 * lamp, 0.42 * lamp] },
    { at: [16, 9, 4], reach: 24, color: [0.3, 0.38, 0.75] },
    { at: lifted > 0.5 ? [11, 11, 15] : [6, 9, 21], reach: ROOM, color: [1.5 * ringing, 0.95 * ringing, 0.3 * ringing] },
  ];
}
