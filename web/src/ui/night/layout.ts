import { NIGHT_END, NIGHT_START } from "./night-data";

/** Where time and price land on the screen. Time runs across the full width; the sky above the chart is left for words. */
export interface Layout {
  width: number;
  height: number;
  left: number;
  right: number;
  priceTop: number;
  priceBottom: number;
  /** Height of the strip under the city, where the hours are written. */
  street: number;
}

const HIGH = 72;
const LOW = 58;

export function makeLayout(width: number, height: number): Layout {
  const margin = Math.max(20, Math.min(64, width * 0.045));
  const portrait = width < 720;
  return {
    width,
    height,
    left: margin,
    right: width - margin,
    priceTop: height * (portrait ? 0.56 : 0.46),
    priceBottom: height * (portrait ? 0.845 : 0.85),
    street: portrait ? 52 : 38,
  };
}

export function timeToX(layout: Layout, ms: number): number {
  return layout.left + ((ms - NIGHT_START) / (NIGHT_END - NIGHT_START)) * (layout.right - layout.left);
}

export function priceToY(layout: Layout, price: number): number {
  return layout.priceTop + ((HIGH - price) / (HIGH - LOW)) * (layout.priceBottom - layout.priceTop);
}
