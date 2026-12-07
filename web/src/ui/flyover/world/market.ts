import { markAt, NIGHT_START } from "../../night/night-data";
import { CALL_AT, pointAt } from "../../night/replay";
import type { Vec3 } from "../gl/view";
import type { BoxList } from "./boxes";
import { spectrum } from "./spectrum";

const CANDLE_MINUTES = 10;
const CANDLE_MS = CANDLE_MINUTES * 60_000;
const PITCH = 7.4;
const WIDTH = 4.2;
const UNITS_PER_DOLLAR = 6;
const START_X = -22;
const ROW_Z = -30;
const BASE = -5;

const LIQUIDATION = pointAt("none", CALL_AT.t).liqPrice ?? CALL_AT.mark * 0.95;
const heightOf = (price: number) => Math.max(0.4, (price - LIQUIDATION) * UNITS_PER_DOLLAR + 3);

interface Candle {
  from: number;
  open: number;
  close: number;
  high: number;
  low: number;
}

const CANDLES: readonly Candle[] = Array.from({ length: Math.ceil((CALL_AT.t - NIGHT_START) / CANDLE_MS) }, (_, index) => {
  const from = NIGHT_START + index * CANDLE_MS;
  const prices = Array.from({ length: CANDLE_MINUTES + 1 }, (_, minute) => markAt(from + minute * 60_000));
  return { from, open: prices[0], close: prices[CANDLE_MINUTES], high: Math.max(...prices), low: Math.min(...prices) };
});

export const CHART_LENGTH = CANDLES.length * PITCH;

/** The top of the newest candle, for the camera to follow. */
export function chartHead(now: number): Vec3 {
  return [START_X + ((now - NIGHT_START) / CANDLE_MS) * PITCH, BASE + heightOf(markAt(now)), ROW_Z];
}

/** SOL every ten minutes of that night, up to `now`. The red beam is where the position gets liquidated. */
export function chart(boxes: BoxList, now: number, danger: number): void {
  boxes.from([START_X, BASE, ROW_Z], () => {
    CANDLES.forEach((candle, index) => {
      if (candle.from >= now) return;
      const done = Math.min(1, (now - candle.from) / CANDLE_MS);
      const close = done < 1 ? markAt(now) : candle.close;
      const [low, high] = [Math.min(candle.open, close), Math.max(candle.open, close)];
      const x = index * PITCH;
      const fell = close < candle.open;
      const color = fell ? "#f0405c" : "#17d48b";
      const fresh = Math.max(0, 1 - (now - candle.from) / (CANDLE_MS * 5));
      boxes.add(x + 0.5, 0, 0.5, WIDTH - 1, Math.max(0.5, heightOf(low) - 0.2), WIDTH - 1, fell ? "#4a2560" : "#1f4a78");
      boxes.add(x, heightOf(low), 0, WIDTH, Math.max(1.2, heightOf(high) - heightOf(low)), WIDTH, color, 0.75 + fresh * 0.6);
      if (done === 1) boxes.add(x + WIDTH / 2 - 0.4, heightOf(candle.low), WIDTH / 2 - 0.4, 0.8, heightOf(candle.high) - heightOf(candle.low) + 1.4, 0.8, color, 0.7);
    });
    boxes.add(-6, heightOf(LIQUIDATION), WIDTH + 1.2, (CHART_LENGTH + 12) * Math.min(1, danger * 1.2), 0.7, 0.7, "#ff3350", 1.3);
  });
}

const CUBE = 2.5;
const STEP = 2.75;
const PER_LAYER = 8;

/**
 * One cube for every SOL in the position. `placed` is how many have landed, and `sold` how many have left again, from
 * the top. Never more than half of them do.
 */
export function stack(boxes: BoxList, size: number, placed: number, sold: number): void {
  const layers = Math.ceil(size / PER_LAYER);
  boxes.add(-1.4, -5, -1.4, 4 * STEP + 2.6, 5, 2 * STEP + 2.6, "#24357f");
  boxes.add(-1, 0, -1, 4 * STEP + 1.8, 0.3, 2 * STEP + 1.8, "#4d63cf", 0.3);
  for (let index = 0; index < size; index++) {
    const landing = Math.min(1, Math.max(0, placed - index));
    const fromTop = size - 1 - index;
    const leaving = fromTop < size / 2 ? Math.min(1, Math.max(0, (sold - fromTop) / 3)) : 0;
    if (landing <= 0 || leaving >= 1) continue;
    const layer = Math.floor(index / PER_LAYER);
    const spot = index % PER_LAYER;
    const side = CUBE * (1 - leaving);
    const inset = (CUBE - side) / 2;
    const height = 0.3 + layer * STEP + (1 - landing) ** 2 * 34 + leaving ** 2 * 26;
    boxes.add((spot % 4) * STEP + inset, height + inset, Math.floor(spot / 4) * STEP + inset, side, side, side, spectrum(layer / (layers - 1 || 1)), 0.55 + leaving * 0.6);
  }
}
