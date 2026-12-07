import type { BoxList } from "./boxes";

/** What's on the gamer's television: a fast car, a pink evening, and the police. */

const WIDE = 14;
const TALL = 8;
const HORIZON = 4.2;
const MIDDLE = WIDE / 2;

/** Where the screen hangs on the wall, and how much bigger than the numbers here it is. The left edge of the picture is the near end. */
const [FRONT, BOTTOM, LEFT_EDGE] = [1.55, 3.9, 22.4];
const SCALE = 1.34;

export const SCREEN = { bottom: BOTTOM, from: LEFT_EDGE - WIDE * SCALE, wide: WIDE * SCALE, tall: TALL * SCALE };

type Paint = (left: number, bottom: number, wide: number, tall: number, color: string, layer: number, glow?: number) => void;

/** Cuts everything off at the edge of the screen. */
const painter = (boxes: BoxList): Paint => (left, bottom, wide, tall, color, layer, glow = 1) => {
  const [from, to] = [Math.max(0, left), Math.min(WIDE, left + wide)];
  const [low, high] = [Math.max(0, bottom), Math.min(TALL, bottom + tall)];
  boxes.add(FRONT + layer * 0.03, BOTTOM + low * SCALE, LEFT_EDGE - to * SCALE, 0.06, (high - low) * SCALE, (to - from) * SCALE, color, glow);
};

const SKY = ["#ff9a62", "#ff7a7a", "#ff5c98", "#d444a8", "#9a38b4", "#5f2fa4"];
const SUN = [3.6, 3.5, 3.2, 2.7, 1.9];
const TOWERS = [0.9, 1.7, 0.6, 1.2, 2.2, 1, 0.5, 1.5, 0.8];

function evening(paint: Paint): void {
  const band = (TALL - HORIZON) / SKY.length;
  SKY.forEach((color, index) => paint(0, HORIZON + index * band, WIDE, band + 0.02, color, 0));
  SUN.forEach((wide, index) => paint(5 - wide / 2, HORIZON + index * 0.44, wide, 0.34, "#fff0cf", 1, 1.1));
  TOWERS.forEach((tall, index) => paint(8.2 + index * 0.66, HORIZON, 0.58, tall, index % 2 ? "#7b2f9c" : "#69278c", 2));
  paint(0, HORIZON - 0.5, MIDDLE, 0.5, "#3f6fe0", 1);
  paint(0, 0, WIDE, HORIZON - 0.3, "#e07a8e", 0);
  paint(MIDDLE, 0, MIDDLE, HORIZON, "#4b2a7c", 1);
}

const STRIPS = 14;

function road(paint: Paint): void {
  for (let strip = 0; strip < STRIPS; strip++) {
    const near = (strip + 1) / STRIPS;
    const half = 0.35 + near * 5.4;
    const tall = HORIZON / STRIPS;
    paint(MIDDLE - half - 0.16 - near * 0.2, HORIZON - near * HORIZON, half * 2 + 0.32 + near * 0.4, tall + 0.02, "#ffe3d8", 2);
    paint(MIDDLE - half, HORIZON - near * HORIZON, half * 2, tall + 0.02, "#2d2458", 3);
  }
}

/** 0 on the horizon and 1 at the bottom of the screen. Things speed up as they come closer. */
const nearness = (index: number, count: number, travelled: number) => ((index / count + travelled) % 1) ** 2.4;

function roadside(paint: Paint, travelled: number): void {
  for (let index = 0; index < 6; index++) {
    const near = nearness(index, 6, travelled * 1.5);
    paint(MIDDLE - 0.05 - near * 0.2, HORIZON * (1 - near) - 0.1, 0.1 + near * 0.4, 0.08 + near * 0.7, "#fff3e6", 4);
  }
  for (let index = 0; index < 4; index++) {
    for (const side of [-1, 1]) {
      const near = nearness(index + (side > 0 ? 0.5 : 0), 4, travelled);
      const [size, foot] = [0.16 + near * 1.5, HORIZON * (1 - near)];
      const x = MIDDLE + side * (0.9 + near * 7.4);
      const top = foot + size * 3.2;
      const layer = 5 + near * 4;
      paint(x - size * 0.12, foot, size * 0.24, size * 3.2, "#2a1450", layer);
      paint(x - size, top - size * 0.1, size * 2, size * 0.3, "#1f7a6c", layer + 0.5);
      paint(x - size * 0.6, top + size * 0.2, size * 1.2, size * 0.28, "#2aa588", layer + 0.5);
      for (const tip of [-1.2, 0.9]) paint(x + size * tip, top - size * 0.45, size * 0.32, size * 0.5, "#1f7a6c", layer + 0.5);
    }
  }
}

function car(paint: Paint, seconds: number): void {
  const x = MIDDLE + Math.sin(seconds * 1.3) * 1.5;
  const low = 0.5 + (Math.floor(seconds * 12) % 2) * 0.05;
  paint(x - 1.9, low - 0.2, 3.8, 0.3, "#140d2e", 11);
  for (const side of [-1.75, 1.05]) paint(x + side, low - 0.1, 0.7, 0.8, "#0d081f", 12);
  paint(x - 1.8, low + 0.35, 3.6, 0.95, "#f7f8ff", 13);
  paint(x - 1.25, low + 1.3, 2.5, 0.75, "#f7f8ff", 13);
  paint(x - 1, low + 1.35, 2, 0.5, "#241a52", 14);
  paint(x - 2, low + 1.28, 4, 0.16, "#19c8e8", 14);
  for (const side of [-1.65, 0.75]) paint(x + side, low + 0.75, 0.9, 0.28, "#ff2d4a", 14, 1.4);
  paint(x - 0.45, low + 0.5, 0.9, 0.32, "#19c8e8", 14);
}

/** Five stars, a little map, and the lights of whoever is behind you. */
function chase(paint: Paint, seconds: number): void {
  const flash = Math.floor(seconds * 3) % 2 === 0;
  for (let star = 0; star < 5; star++) {
    const left = WIDE - 4.3 + star * 0.8;
    paint(left, 7.1, 0.56, 0.22, flash ? "#ffffff" : "#b9a6e8", 16, 1.2);
    paint(left + 0.17, 6.92, 0.22, 0.58, flash ? "#ffffff" : "#b9a6e8", 16, 1.2);
  }
  paint(0.4, 0.4, 2.8, 2, "#120c2c", 16);
  paint(1.5, 0.4, 0.3, 2, "#6a6399", 17);
  paint(0.4, 1.3, 2.8, 0.26, "#6a6399", 17);
  paint(1.5, 1.3, 0.3, 1.1, "#ff58d0", 18, 1.1);
  paint(1.46, 1.1, 0.4, 0.4, "#ffffff", 19, 1.2);
  paint(0, 0, 0.3, TALL, flash ? "#ff2d4a" : "#2d6bff", 20, 1.2);
  paint(WIDE - 0.3, 0, 0.3, TALL, flash ? "#2d6bff" : "#ff2d4a", 20, 1.2);
}

export function drive(boxes: BoxList, seconds: number): void {
  const paint = painter(boxes);
  evening(paint);
  road(paint);
  roadside(paint, seconds * 0.42);
  car(paint, seconds);
  chase(paint, seconds);
}
