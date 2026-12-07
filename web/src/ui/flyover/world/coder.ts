import type { Light } from "../gl/renderer";
import type { Vec3 } from "../gl/view";
import type { BoxList } from "./boxes";
import { phone, type PhoneState, ROOM, shell } from "./room";

const SKIN = "#8a5a3f";
const HAIR = "#120d20";
const HOODIE = "#27b487";

export const CODER_PHONE: { rest: Vec3; ear: Vec3 } = { rest: [20.4, 7.7, 5.2], ear: [15.5, 12.3, 12.2] };

/** Line lengths and indents, so the screen looks like code and not like stripes. */
const CODE = [[0, 5], [1, 7], [2, 4], [2, 6], [1, 2], [0, 3], [1, 6], [2, 5], [1, 4], [0, 1]] as const;
const INK = ["#b78bff", "#5fd0ff", "#43e8a8", "#ffffff"];

export function coderRoom(boxes: BoxList, call: PhoneState): void {
  shell(boxes, { floor: "#35508f", board: "#284077", wall: "#2f6f8f", side: "#28607f" });
  boxes.add(7, 0.02, 9, 15, 0.3, 13, "#2a3f86");
  desk(boxes, call.seconds);
  shelf(boxes);
  person(boxes, call);
  phone(boxes, call);
}

function desk(boxes: BoxList, seconds: number): void {
  boxes.add(5, 6.6, 1.5, 19.5, 1, 7.5, "#c78f5c");
  for (const x of [5.4, 23]) for (const z of [2, 7.8]) boxes.add(x, 0, z, 1, 6.6, 0.9, "#8a5a3c");
  boxes.add(12, 7.6, 2.4, 3.4, 1.4, 1.6, "#1a2450");
  boxes.add(7.6, 8.8, 2.6, 12.4, 7.4, 0.8, "#131b42");
  boxes.add(8.1, 9.3, 3.3, 11.4, 6.4, 0.2, "#0b1233", 1);
  const offset = Math.floor(seconds * 1.4);
  for (let row = 0; row < 8; row++) {
    const [indent, length] = CODE[(row + offset) % CODE.length];
    const typed = row === 7 ? ((seconds * 1.4) % 1) * length : length;
    boxes.add(8.7 + indent * 0.9, 14.9 - row * 0.74, 3.5, typed, 0.4, 0.15, INK[(row + offset) % INK.length], 1.1);
  }
  boxes.add(11, 7.6, 6, 6.4, 0.4, 2.2, "#e6e9ff");
  boxes.add(6.2, 7.6, 6, 1.5, 1.9, 1.5, "#ff8a5c");
  boxes.add(6.5, 9.4, 6.3, 0.9, 0.15, 0.9, "#4a2a1a");
}

function shelf(boxes: BoxList): void {
  for (const y of [6, 10.6]) boxes.add(0, y, 8, 3, 0.6, 15, "#c78f5c");
  const spines = ["#b78bff", "#5fd0ff", "#43e8a8", "#ff8a5c", "#f1f3ff", "#e8718d"];
  for (let i = 0; i < 9; i++) boxes.add(0.3, 6.6, 8.6 + i * 1.25, 2, 2.4 + ((i * 7) % 4) * 0.4, 1, spines[(i * 5) % spines.length]);
  for (let i = 0; i < 5; i++) boxes.add(0.3, 11.2, 15 + i * 1.3, 2, 2.2 + ((i * 3) % 3) * 0.5, 1, spines[(i * 4 + 1) % spines.length]);
  boxes.add(0.6, 11.2, 9.6, 2, 1.6, 2, "#f1f3ff");
  boxes.add(0.2, 12.8, 9.2, 2.8, 2.2, 2.8, "#43c07a");
  // A plant, and the box a pizza came in.
  boxes.add(2, 0, 2, 3, 3, 3, "#e9855a");
  boxes.add(1.6, 3, 1.6, 3.8, 4, 3.8, "#2fa56a");
  boxes.add(2.4, 7, 2.4, 2.2, 2.4, 2.2, "#43c07a");
  boxes.add(21, 0, 20, 5, 0.8, 5, "#d9b48a");
}

function person(boxes: BoxList, { lifted, seconds }: PhoneState): void {
  const tap = (phase: number) => (lifted > 0.1 ? 0 : Math.max(0, Math.sin(seconds * 13 + phase)) * 0.35);
  boxes.add(13, 0, 13.4, 1.4, 4, 1.4, "#1a2450");
  boxes.add(10.6, 0, 12.8, 6.2, 0.7, 2.6, "#1a2450");
  boxes.add(10.4, 4, 10.6, 6.8, 1.2, 6, "#2b3a86");
  boxes.add(10.6, 5.2, 16, 6.4, 7, 1, "#2b3a86");
  for (const x of [11.2, 14.4]) {
    boxes.add(x, 5.2, 8.4, 2, 1.8, 6, "#31407f");
    boxes.add(x, 0.6, 8, 2, 4.8, 1.8, "#31407f");
    boxes.add(x, 0, 6.8, 2, 0.9, 3, "#ffffff");
  }
  boxes.add(11, 5.4, 12.2, 5.6, 6.6, 3.6, HOODIE);
  boxes.add(11.8, 11.6, 14.8, 4, 1.4, 1.6, "#1f9a73");
  boxes.add(12, 12.2, 12.2, 3.6, 3.4, 3.4, SKIN);
  boxes.add(11.7, 13.8, 12.4, 4.2, 2.4, 3.6, HAIR);
  boxes.add(9.6, 9 + tap(0), 7.8, 1.5, 1.6, 6.4, HOODIE);
  boxes.add(9.7, 8.5 + tap(0), 6.6, 1.3, 1.1, 1.4, SKIN);
  if (lifted > 0.3) {
    boxes.add(16.5, 9.2, 12.8, 1.5, 3, 1.8, HOODIE);
    boxes.add(16.3, 12, 12.6, 1.3, 1.6, 1.4, SKIN);
  } else {
    boxes.add(16.5, 9 + tap(2), 7.8, 1.5, 1.6, 6.4, HOODIE);
    boxes.add(16.6, 8.5 + tap(2), 6.6, 1.3, 1.1, 1.4, SKIN);
  }
}

export const coderLights = ({ ringing, lifted }: PhoneState): Light[] => [
  { at: [14, 12, 8], reach: 24, color: [0.62, 0.72, 1.25] },
  { at: [5, 13, 18], reach: 26, color: [0.5, 0.36, 0.22] },
  { at: lifted > 0.5 ? [19, 14, 15] : [22, 12, 9], reach: ROOM, color: [1.4 * ringing, 0.9 * ringing, 0.28 * ringing] },
];
