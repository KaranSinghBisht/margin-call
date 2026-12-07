/**
 * A play account can pretend that every price is lower or higher. Its bets have to live in the same world, or a crash would sink the
 * position and leave the bet on it untouched. A level costs what the market charges today for a move of the same size, and it pays once the
 * pretend price gets there. Pure.
 */

import type { PriceMarket } from "./cover";
import { strikeOf } from "./names";

/** Right at the level, it's all but certain. */
const AT_THE_LEVEL = 0.97;
const CHEAPEST = 0.01;
/** Between buying and selling. */
const SPREAD = 0.01;

const gapTo = (level: number, price: number) => Math.abs(level / price - 1);

/** What the market charges today for a move of `gap`, read off its levels in the same direction. */
function costOf(gap: number, market: PriceMarket, event: readonly PriceMarket[], live: number): number {
  const down = strikeOf(market.event, market.title)?.down;
  const levels = event.flatMap((one) => {
    const strike = strikeOf(one.event, one.title);
    const ahead = strike && (strike.down ? strike.level < live : strike.level > live);
    return strike && ahead && strike.down === down && one.open && one.buyYes > 0 ? [{ gap: gapTo(strike.level, live), yes: one.buyYes }] : [];
  });
  const curve = [{ gap: 0, yes: AT_THE_LEVEL }, ...levels.sort((a, b) => a.gap - b.gap)];
  const next = curve.findIndex((point) => point.gap >= gap);
  // Further than any level the market has: less likely the further it is.
  const last = curve[curve.length - 1];
  if (next === -1) return last.gap > 0 ? last.yes * (last.gap / gap) ** 2 : last.yes;
  if (next === 0) return curve[0].yes;
  const [from, to] = [curve[next - 1], curve[next]];
  return from.yes + ((to.yes - from.yes) * (gap - from.gap)) / (to.gap - from.gap);
}

const within = (value: number) => Math.min(0.99, Math.max(CHEAPEST, value));

export interface PretendMarket extends PriceMarket {
  /** The pretend price has got there, so YES has won. */
  reached: boolean;
}

/** One market as it would be at the pretend price. `event` has all the levels of the same event. */
export function pretendMarket(market: PriceMarket, event: readonly PriceMarket[], live: number, pretend: number): PretendMarket {
  const strike = strikeOf(market.event, market.title);
  if (!strike) return { ...market, reached: false };
  if (strike.down ? pretend <= strike.level : pretend >= strike.level) return { ...market, open: false, reached: true };
  const yes = within(costOf(gapTo(strike.level, pretend), market, event, live));
  return { ...market, reached: false, buyYes: yes, buyNo: within(1 - yes + SPREAD), sellYes: within(yes - SPREAD), sellNo: within(1 - yes - SPREAD) };
}
