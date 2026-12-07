import { PRICE_LINE } from "../night/night-data";

/**
 * A screen collapses into a crack of pixels, and the crack tears open onto the next one. The crack is SOL's price on the night of
 * December 3, running from 11 PM at the top to noon at the bottom.
 */

const GROUND = "#050a22";
const SPECTRUM = [[153, 69, 255], [25, 169, 237], [20, 226, 140]] as const;
/** Below this the crack no longer reaches the top and bottom of the screen. */
const SHORT = 0.16;
const REACH = 7;

const clamp = (t: number) => Math.max(0, Math.min(1, t));

const hash = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

const LOWEST = Math.min(...PRICE_LINE.map((point) => point.price));
const HIGHEST = Math.max(...PRICE_LINE.map((point) => point.price));

/** From -1 at the night's lowest price to 1 at its highest. */
function priceAt(share: number): number {
  const point = PRICE_LINE[Math.round(clamp(share) * (PRICE_LINE.length - 1))];
  return ((point.price - LOWEST) / (HIGHEST - LOWEST)) * 2 - 1;
}

function colorAt(share: number, strength: number): string {
  const [from, to, t] = share < 0.5 ? [SPECTRUM[0], SPECTRUM[1], share * 2] : [SPECTRUM[1], SPECTRUM[2], share * 2 - 1];
  const channels = from.map((value, index) => Math.round(value + (to[index] - value) * t));
  return `rgb(${channels.join(" ")} / ${strength.toFixed(2)})`;
}

interface Row {
  y: number;
  index: number;
  share: number;
  left: number;
  right: number;
}

function rowAt(index: number, cell: number, columns: number, rows: number, open: number, beat: number): Row {
  const share = index / rows;
  const middle = columns * (0.5 + priceAt(share) * 0.13);
  const half = open ** 2.1 * columns * 0.74;
  const rough = 1 + open * 5;
  const left = Math.round(middle - half - (hash(index, 1) + hash(index + beat, 2) * 0.35) * rough);
  const right = Math.round(middle + half + (hash(index, 3) + hash(index + beat, 4) * 0.35) * rough);
  return { y: index * cell, index, share, left, right };
}

function paintSparks(ctx: CanvasRenderingContext2D, row: Row, cell: number, beat: number): void {
  for (let away = 1; away <= REACH; away++) {
    for (const column of [row.left - away, row.right + away]) {
      const chance = hash(column * 1.7, row.index + Math.floor(beat / 2) * 0.13);
      if (chance > 0.62 * (1 - away / REACH) ** 1.4) continue;
      ctx.fillStyle = colorAt(row.share, 0.75 * (1 - away / REACH) * (0.4 + chance));
      ctx.fillRect(column * cell, row.y, cell - 1, cell - 1);
    }
  }
}

export interface RiftSize {
  width: number;
  height: number;
  cell: number;
}

/** `progress` runs from 0, the first screen whole, through 0.5, only the crack, to 1, the second screen whole. */
export function paintRift(ctx: CanvasRenderingContext2D, { width, height, cell }: RiftSize, progress: number, seconds: number): void {
  ctx.clearRect(0, 0, width, height);
  const open = Math.abs(progress - 0.5) * 2;
  if (open >= 0.985) return;
  const [columns, rows] = [Math.ceil(width / cell), Math.ceil(height / cell)];
  const beat = Math.floor(seconds * 9);
  const visible = clamp(open / SHORT) ** 0.7 * 0.5 + 0.06;
  ctx.fillStyle = GROUND;
  for (let index = 0; index < rows; index++) {
    const row = rowAt(index, cell, columns, rows, open, beat);
    ctx.fillStyle = GROUND;
    if (open < SHORT && Math.abs(row.share - 0.5) > visible) {
      ctx.fillRect(0, row.y, width, cell);
      continue;
    }
    ctx.fillRect(0, row.y, row.left * cell, cell);
    ctx.fillRect(row.right * cell, row.y, width - row.right * cell, cell);
    for (const column of [row.left, row.right - 1]) {
      ctx.fillStyle = GROUND;
      ctx.fillRect(column * cell, row.y, cell, cell);
      ctx.fillStyle = colorAt(row.share, 1);
      ctx.fillRect(column * cell, row.y, cell - 1, cell - 1);
    }
    if (hash(row.index, beat + 5) > 0.55) {
      ctx.fillStyle = colorAt(row.share, 0.8);
      ctx.fillRect((row.left - 1) * cell, row.y, cell - 1, cell - 1);
      ctx.fillRect(row.right * cell, row.y, cell - 1, cell - 1);
    }
    paintSparks(ctx, row, cell, beat);
  }
}
