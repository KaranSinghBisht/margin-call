/** How much to cut, how long to hold and which price someone means. */

import { DEFAULT_HOLD_MINUTES, MAX_HOLD_MINUTES } from "../types";
import { type HeardNumber, numbersIn } from "./numbers";

export type CutAmount = { by: "bps"; bps: number } | { by: "size"; size: number } | { by: "usd"; usd: number };

export type PriceTarget =
  | { by: "price"; price: number }
  | { by: "percent"; percent: number } // signed, from the current price
  | { by: "dollars"; dollars: number } // signed, from the current price
  | { by: "against"; percent: number }; // "moves 10 percent against me"

export const CUT_VERB =
  /\b(cut|trim|reduce|shrink|lighten|sell|close|exit|cover|unwind|flatten|dump|buy (it |them )?back|get (me |us )?out|take (it|me) off|derisk)\b/;
const TRIM_VERB = /\b(cut|trim|reduce|shrink|lighten|derisk)\b/;

const FRACTIONS: [RegExp, number][] = [
  [/\b(three|3) quarters?\b/, 7500],
  [/\b(two|2) thirds?\b/, 6667],
  [/\bquarter\b/, 2500],
  [/\bthird\b/, 3334],
  [/\bhalf\b/, 5000],
  [/\b(all|everything|whole|entire|entirely|completely|fully|full|the lot)\b/, 10_000],
];

/** "half", "30 percent", "20 SOL", "500 dollars". Without an amount, "cut it" is half and "close it" is all. */
export function cutAmount(text: string): CutAmount {
  const [number] = numbersIn(text);
  if (number && number.value > 0 && !/quarter|third/.test(text)) {
    if (number.unit === "percent") return { by: "bps", bps: Math.min(10_000, Math.round(number.value * 100)) };
    return number.unit === "dollars" ? { by: "usd", usd: number.value } : { by: "size", size: number.value };
  }
  const fraction = FRACTIONS.find(([pattern]) => pattern.test(text));
  if (fraction) return { by: "bps", bps: fraction[1] };
  return { by: "bps", bps: TRIM_VERB.test(text) ? 5000 : 10_000 };
}

/** "for half an hour", "20 minutes", "two hours" (capped at half an hour, the guard's limit). */
export function holdTime(text: string): { minutes: number; capped: boolean } {
  if (/\bhalf (an )?hour\b/.test(text)) return { minutes: 30, capped: false };
  const unit = /\b(hours?|hrs?|minutes?|mins?)\b/.exec(text);
  if (!unit) return { minutes: DEFAULT_HOLD_MINUTES, capped: /\b(tonight|tomorrow|morning|day|days|week)\b/.test(text) };
  const count = numbersIn(text.slice(0, unit.index)).at(-1)?.value ?? 1;
  const asked = unit[1].startsWith("h") ? count * 60 : count;
  const minutes = Math.max(1, Math.min(MAX_HOLD_MINUTES, Math.round(asked)));
  return { minutes, capped: asked > MAX_HOLD_MINUTES };
}

const DOWN = /\b(drops?|dropped|falls?|fell|down|lower|dips?|dumps?|crash(es)?|sinks?|loses?|less)\b/;
const UP = /\b(up|rises?|rose|rall(y|ies)|pumps?|gains?|higher|climbs?|jumps?|moons?|more)\b/;
const TO_PRICE = /\b(?:to|at|hits?|reaches?|touches?)\b/;

/** The price someone is asking about: "goes to 60", "drops 10 percent", "falls by five dollars", "doubles". */
export function priceTarget(text: string): PriceTarget | null {
  if (/\bdoubles?\b/.test(text)) return { by: "percent", percent: 100 };
  if (/\bhal(ves|ved|f)\b/.test(text)) return { by: "percent", percent: -50 };
  const number = targetNumber(text);
  if (!number) return null;
  if (number.unit === "percent") {
    if (/\bagainst (me|us|it|you)\b/.test(text)) return { by: "against", percent: number.value };
    if (DOWN.test(text)) return { by: "percent", percent: -number.value };
    return UP.test(text) ? { by: "percent", percent: number.value } : null;
  }
  const relative = !TO_PRICE.test(text) && (number.unit === "dollars" || /\b(by|another|more|further)\b/.test(text));
  if (relative && (DOWN.test(text) || UP.test(text))) {
    return { by: "dollars", dollars: DOWN.test(text) ? -number.value : number.value };
  }
  return { by: "price", price: number.value };
}

/** The number after "to", "at" or "hits" if there is one ("from 66 to 60" → 60), else the first number. */
function targetNumber(text: string): HeardNumber | undefined {
  for (const part of text.split(TO_PRICE).slice(1).reverse()) {
    const [number] = numbersIn(part);
    if (number) return number;
  }
  return numbersIn(text)[0];
}
