import { dotSize } from "../dots/to-dots";
import { LIQUIDATION_TIMES, NIGHT_END, NIGHT_START } from "./night-data";
import { type Layout, timeToX } from "./layout";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * One lit window per liquidated wallet. Wallets liquidated in the same few minutes share a building, so the skyline is a
 * histogram of the night.
 */
export interface City {
  buildings: Box[];
  windows: (Box & { goesDarkAt: number })[];
}

const MINUTE = 60_000;
const BIN_CHOICES = [5, 10, 15, 20, 30];
const MIN_BUILDING_WIDTH = 15;

function chooseBin(layout: Layout): number {
  const pixelsPerMinute = (layout.right - layout.left) / ((NIGHT_END - NIGHT_START) / MINUTE);
  return BIN_CHOICES.find((bin) => bin * pixelsPerMinute >= MIN_BUILDING_WIDTH) ?? BIN_CHOICES[BIN_CHOICES.length - 1];
}

function groupByBin(binMs: number): Map<number, number[]> {
  const bins = new Map<number, number[]>();
  for (const ms of LIQUIDATION_TIMES) {
    const bin = Math.floor((ms - NIGHT_START) / binMs);
    bins.set(bin, [...(bins.get(bin) ?? []), ms]);
  }
  return bins;
}

export function buildCity(layout: Layout): City {
  const binMs = chooseBin(layout) * MINUTE;
  const bins = groupByBin(binMs);
  const width = timeToX(layout, NIGHT_START + binMs) - layout.left;
  const dot = dotSize(layout.width);
  const onDots = (value: number) => Math.round(value / dot) * dot;
  const spacing = dot * 2;
  const perRow = Math.max(3, Math.floor((width - 3) / spacing));
  const pane = dot;
  const inset = (width - (perRow - 1) * spacing - pane) / 2;
  const tallest = Math.ceil(Math.max(...[...bins.values()].map((group) => group.length)) / perRow);
  const base = layout.height - layout.street;
  // Whole dots, so that no window is smeared over two. Small ones touch before the towers reach the price.
  const pitch = (tallest + 1) * dot * 2 < (layout.height - layout.priceTop) * 0.6 ? dot * 2 : dot;
  const city: City = { buildings: [], windows: [] };
  for (const [bin, group] of bins) {
    const x = onDots(layout.left + bin * width);
    const rows = Math.ceil(group.length / perRow);
    city.buildings.push({ x, y: base - (rows + 0.7) * pitch, width, height: (rows + 0.7) * pitch });
    // Latest first, so a building goes dark from the top down.
    [...group].reverse().forEach((goesDarkAt, index) => {
      const y = base - (Math.floor(index / perRow) + 1) * pitch;
      city.windows.push({ x: onDots(x + inset) + (index % perRow) * spacing, y: onDots(y), width: pane, height: pane, goesDarkAt });
    });
  }
  return city;
}
