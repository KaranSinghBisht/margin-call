/** "What are the odds SOL goes up in the next hour?" Answered from World's "up or down" markets, never guessed. Pure. */

import { numbersIn } from "../hear/numbers";
import { price } from "../speak/numbers";

/** A market on whether a price ends higher than it started, in a window that is running now. */
export interface SoonQuote {
  symbol: string;
  /** How long the window is. */
  minutes: number;
  /** What traders give "up", from 0 to 1. */
  up: number;
  /** The price it has to be at or above. */
  beat: number;
  closesAt: number;
}

const ABOUT_SOON = /\b(up or down|(go|goes|going|went|be|end|ends) (up|down|higher|lower|green|red)|(next|within|this|coming) (the )?(few |couple of )?(\w+ )?(hour|minutes?|mins?)|an hour|soon|short term|(say|think) about)\b/;
const DOWN = /\b(down|lower|red|drops?|falls?|dips?|crash(es)?|dumps?)\b/;

/** True when they ask about a direction or the next minutes, and not about a price level. */
export const asksSoon = (text: string) => ABOUT_SOON.test(text) && !/\$\s*\d|\b(hits?|reach(es)?|gets? to)\b/.test(text);

function windowIn(text: string): number {
  const amount = /\b(minutes?|mins?)\b/.test(text) ? numbersIn(text)[0]?.value : undefined;
  return amount ?? 60;
}

const left = (ms: number) => {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes === 1 ? "a minute" : `${minutes} minutes`;
};

/** The window that fits best, or null when World has none for this market. */
export function soonAnswer(quotes: readonly SoonQuote[], text: string, symbol: string | null, now: number): string | null {
  const wanted = windowIn(text);
  const [best] = quotes.filter((quote) => quote.symbol === symbol && quote.closesAt > now).sort((a, b) => Math.abs(a.minutes - wanted) - Math.abs(b.minutes - wanted));
  if (!best) return null;
  const down = DOWN.test(text) && !/\bup or down\b/.test(text);
  const chance = Math.min(99, Math.max(1, Math.round((down ? 1 - best.up : best.up) * 100)));
  return `On World, traders give ${best.symbol} ${/^(8|11$|18$)/.test(String(chance)) ? "an" : "a"} ${chance} percent chance of being ${down ? "below" : "at or above"} ${price(best.beat)} in ${left(best.closesAt - now)}.`;
}
