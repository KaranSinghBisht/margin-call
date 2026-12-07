import recording from "@/replay/dec3.json";
import liquidations from "../data/liquidations.json";
import night from "../data/sol-night.json";

const MINUTE = 60_000;

/** The window on screen: 11 PM on Wednesday to noon on Thursday, New York time. */
export const NIGHT_START = night.startMs;
export const NIGHT_END = night.startMs + 13 * 60 * MINUTE;

export interface PricePoint {
  ms: number;
  price: number;
}

function findLow(): PricePoint {
  const lows = night.low.slice(0, (NIGHT_END - NIGHT_START) / night.stepMs + 1);
  const price = Math.min(...lows);
  return { ms: night.startMs + lows.indexOf(price) * night.stepMs, price };
}

/** The lowest price of the night. */
export const NIGHT_LOW: PricePoint = findLow();

/** Minutes where something happened use the price it happened at, which is that minute's low rather than its close. */
const EXACT = new Map<number, number>([
  [NIGHT_LOW.ms, NIGHT_LOW.price],
  [recording.callAt.t, recording.callAt.mark],
  ...Object.values(recording.branches).flatMap((branch) =>
    branch.events.map((event): [number, number] => [event.t, event.mark]),
  ),
]);

const POINTS: readonly PricePoint[] = night.close.map((close, index) => {
  const ms = night.startMs + index * night.stepMs;
  return { ms, price: EXACT.get(ms) ?? close };
});

/** Phoenix's mark price, one point a minute. */
export const PRICE_LINE = POINTS.filter((point) => point.ms <= NIGHT_END);

/** The mark price at a moment, joined up between the one-minute points. */
export function markAt(ms: number): number {
  const position = Math.max(0, Math.min(POINTS.length - 1, (ms - night.startMs) / night.stepMs));
  const index = Math.min(POINTS.length - 2, Math.floor(position));
  return POINTS[index].price + (POINTS[index + 1].price - POINTS[index].price) * (position - index);
}

/** When each wallet was first liquidated on Phoenix, inside the window on screen. */
export const LIQUIDATION_TIMES: readonly number[] = liquidations.minutes
  .map((minute) => liquidations.startMs + minute * MINUTE)
  .filter((ms) => ms <= NIGHT_END);
