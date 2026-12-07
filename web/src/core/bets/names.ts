/** Prediction markets name things for a screen: "What price will Solana hit in 2026?" and "↓ 50". These say them out loud. */

import { price } from "../speak/numbers";

export interface Strike {
  /** "Solana", as the event names it. */
  asset: string;
  /** True for "dips to", false for "reaches". */
  down: boolean;
  level: number;
  /** "in 2026", "on December 7", "between December 7 and 13". */
  period: string;
}

const PRICE_EVENT = /^what price will (.+?) hit\s+(.+?)\??$/i;
const STRIKE = /^\s*([↑↓])\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?\s*$/i;
const RANGE = /^([A-Za-z]+) (\d{1,2})\s*[-–]\s*(\d{1,2})$/;
const LONGEST = 90;

function period(raw: string): string {
  const text = raw.trim();
  const range = RANGE.exec(text);
  if (range) return `between ${range[1]} ${range[2]} and ${range[3]}`;
  return /^(in|on|by|before|this|today|tomorrow)\b/i.test(text) ? text : `by ${text}`;
}

/** The level that a "What price will … hit" market is about, or null for any other market. */
export function strikeOf(event: string, market: string): Strike | null {
  const what = PRICE_EVENT.exec(event.trim());
  const level = STRIKE.exec(market);
  if (!what || !level) return null;
  const value = Number(level[2].replace(/,/g, "")) * (level[3] ? 1_000 : 1);
  return Number.isFinite(value) && value > 0 ? { asset: what[1], down: level[1] === "↓", level: value, period: period(what[2]) } : null;
}

/** "Solana dips to $50 in 2026". A NO is the opposite: "Solana stays above $50 in 2026". */
export function strikeName({ asset, down, level, period: when }: Strike, yes = true): string {
  const verb = yes ? (down ? "dips to" : "reaches") : down ? "stays above" : "stays below";
  return `${asset} ${verb} ${price(level)} ${when}`;
}

/** Cuts at a word, so a long title doesn't run on. */
function shorten(text: string): string {
  const clean = text.replace(/\s+/g, " ").replace(/\?+$/, "").trim();
  return clean.length <= LONGEST ? clean : `${clean.slice(0, LONGEST).replace(/\s+\S*$/, "")}`;
}

/** What a bet is on, the way it's said: "Lakers, in Lakers vs. Celtics", "yes on US Bitcoin reserve before 2027". */
export function betName(event: string, market: string, yes: boolean): string {
  const strike = strikeOf(event, market);
  if (strike) return strikeName(strike, yes);
  const short = shorten(event.split(" - ")[0]);
  const pick = market.trim();
  if (/^(yes|no)$/i.test(pick) || pick.toLowerCase() === short.toLowerCase()) {
    const agrees = /^no$/i.test(pick) ? !yes : yes;
    return `${agrees ? "yes" : "no"} on ${short}`;
  }
  return `${yes ? "" : "against "}${shorten(pick)}, in ${short}`;
}
