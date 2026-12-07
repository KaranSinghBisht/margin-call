import type { Light } from "../gl/renderer";
import type { Vec3 } from "../gl/view";
import type { BoxList } from "./boxes";
import { drive, SCREEN } from "./drive";
import { phone, type PhoneState, ROOM, shell } from "./room";

const SKIN = "#e8b58e";
const HAIR = "#d0552c";
const SHIRT = "#f2c230";

export const GAMER_PHONE: { rest: Vec3; ear: Vec3 } = { rest: [17, 3.4, 21], ear: [15.4, 8.4, 15.7] };

export function gamerRoom(boxes: BoxList, call: PhoneState): void {
  shell(boxes, { floor: "#6b3f86", board: "#54306c", wall: "#7a3a86", side: "#683076" });
  boxes.add(6, 0.02, 5, 18, 0.3, 17, "#8a4fb0");
  television(boxes, call.seconds);
  cabinet(boxes, call.seconds);
  person(boxes, call);
  boxes.add(15.6, 0.3, 19.6, 5, 3, 5, "#c78f5c");
  boxes.add(18.8, 3.3, 20.2, 1.2, 2.2, 1.2, "#43e8a8");
  phone(boxes, call);
}

function television(boxes: BoxList, seconds: number): void {
  const { bottom, from, wide, tall } = SCREEN;
  boxes.add(0.2, 0, 4.4, 4, 2.6, 17, "#3a2560");
  boxes.add(0.6, bottom - 0.4, from - 0.4, 0.9, tall + 0.8, wide + 0.8, "#120d20");
  drive(boxes, seconds);
}

function cabinet(boxes: BoxList, seconds: number): void {
  boxes.add(18, 0, 0.4, 6.4, 12, 5, "#2547b8");
  boxes.add(18, 12, 0.4, 6.4, 2, 5.6, "#ff5c7a", 0.75);
  boxes.add(18.7, 6.8, 5.4, 5, 4.2, 0.2, "#0b1233", 1);
  for (let i = 0; i < 6; i++) boxes.add(19 + (i % 3) * 1.6, 9.4 - Math.floor(i / 3) * 1.1, 5.6, 1, 0.7, 0.1, i % 2 ? "#43e8a8" : "#b78bff", 1);
  boxes.add(19 + (Math.sin(seconds * 2) + 1) * 1.6, 7.2, 5.6, 1.2, 0.5, 0.1, "#ffffff", 1.1);
  boxes.add(18, 5.2, 5, 6.4, 1, 2.2, "#3a63e0");
  boxes.add(19.4, 6.2, 5.8, 0.6, 1, 0.6, "#ff5c7a");
  // A strip of light along the top of the wall, and a poster.
  boxes.add(0, 14.4, 0, 18, 0.5, 0.4, "#b78bff", 1.1);
  boxes.add(6, 5.6, 0, 7, 7.4, 0.3, "#f1f3ff");
  boxes.add(6.6, 6.2, 0.2, 5.8, 6.2, 0.3, "#ff6f91");
  boxes.add(6.6, 6.2, 0.3, 5.8, 1.6, 0.3, "#5f2fa4");
  boxes.add(8, 7.8, 0.4, 3, 2.4, 0.3, "#fff0cf");
}

function person(boxes: BoxList, { lifted, seconds }: PhoneState): void {
  const lean = lifted > 0.1 ? 0 : Math.round(Math.sin(seconds * 2.2)) * 0.4;
  boxes.add(12.4, 0.3, 9.4, 8, 3, 9, "#19a9ed");
  boxes.add(17.2, 3.3, 10, 3.4, 4, 7.8, "#1692cc");
  for (const z of [11, 14.2]) {
    boxes.add(8, 2.8, z, 7, 1.9, 2, "#31407f");
    boxes.add(7.4, 0.3, z, 1.8, 3.8, 2, "#31407f");
    boxes.add(6.4, 0.3, z, 2.8, 0.9, 2, "#ffffff");
  }
  boxes.from([0, 0, lean], () => {
    boxes.add(13.6, 3, 11, 3.4, 6.2, 5.4, SHIRT);
    boxes.add(13.5, 9.2, 12, 3.4, 3.4, 3.5, SKIN);
    boxes.add(14, 10.6, 11.7, 3.4, 2.6, 4.1, HAIR);
    boxes.add(10.2, 5.6, 10, 5, 1.5, 1.5, SHIRT);
    boxes.add(9, 5.5, 10.6, 1.4, 1.3, 1.3, SKIN);
    if (lifted > 0.3) {
      boxes.add(14, 6, 16.4, 2, 3, 1.5, SHIRT);
      boxes.add(14.8, 8.4, 16.4, 1.4, 1.5, 1.3, SKIN);
    } else {
      boxes.add(10.2, 5.6, 16, 5, 1.5, 1.5, SHIRT);
      boxes.add(9, 5.5, 15.4, 1.4, 1.3, 1.3, SKIN);
    }
    boxes.add(8.4, 5.7, 11.6, 1.8, 1, 4, "#f1f3ff");
  });
}

export const gamerLights = ({ ringing, lifted, seconds }: PhoneState): Light[] => [
  { at: [6, 9, 13], reach: 26, color: Math.floor(seconds * 3) % 2 ? [1.15, 0.5, 0.82] : [0.95, 0.5, 1] },
  { at: [10, 14, 4], reach: 26, color: [0.72, 0.36, 1.1] },
  { at: lifted > 0.5 ? [18, 12, 19] : [20, 8, 23], reach: ROOM, color: [1.4 * ringing, 0.9 * ringing, 0.28 * ringing] },
];
