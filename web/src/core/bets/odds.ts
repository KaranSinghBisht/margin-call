/** "What are the odds Solana hits 80?" Answered from what prediction markets charge, never guessed. Pure. */

import { ALIASES } from "../hear/market";
import { numbersIn } from "../hear/numbers";
import { price } from "../speak/numbers";
import type { AccountFacts } from "../types";
import { asksSoon, soonAnswer } from "./soon";

/** A "What price will … hit" market, with the price of a YES and a NO contract. */
export interface OddsQuote {
  marketId: string;
  /** What a YES means: "Solana reaches $80 in December". */
  spoken: string;
  /** The market's symbol on Phoenix: "SOL". */
  symbol: string;
  down: boolean;
  level: number;
  buyYes: number;
  buyNo: number;
  closesAt: number | null;
}

export const NO_ODDS = "I don't have prediction market prices for that right now.";
const DOWN = /\b(drop|drops|fall|falls|dip|dips|below|under|down|crash|crashes|dump|dumps|lower|sink|sinks)\b/;
const UP = /\b(rise|rises|above|over|up|pump|pumps|moon|higher|climb|climbs|break|breaks)\b/;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const chance = (yes: number) => `${Math.round(yes * 100)} percent`;
const closesFirst = (a: OddsQuote, b: OddsQuote) => (a.closesAt ?? Infinity) - (b.closesAt ?? Infinity);

/** The market named in the sentence, or the one the call is about, among those with quotes. */
function symbolIn(text: string, quotes: readonly { symbol: string }[], fallback: string | null): string | null {
  const named = [...ALIASES].find(([symbol, names]) => quotes.some((quote) => quote.symbol === symbol) && names.some((name) => new RegExp(`\\b${name}\\b`).test(text)));
  if (named) return named[0];
  return quotes.some((quote) => quote.symbol === fallback) ? fallback : (quotes[0]?.symbol ?? null);
}

const priceOf = (facts: AccountFacts, symbol: string) =>
  facts.markets?.find((market) => market.symbol === symbol)?.price ?? facts.positions.find((position) => position.symbol === symbol)?.markPrice ?? null;

/** Both sides nearest to the price, when no level was asked about. */
function aroundThePrice(quotes: OddsQuote[], now: number | null, pretend: boolean): string {
  const nearest = (down: boolean) => quotes.filter((quote) => quote.down === down).sort((a, b) => Math.abs(a.level - (now ?? a.level)) - Math.abs(b.level - (now ?? b.level)) || closesFirst(a, b))[0];
  const both = [nearest(false), nearest(true)].filter((quote) => quote !== undefined);
  return both.length ? `${pretend ? "At your pretend prices" : "On Jupiter"}: ${both.map((quote) => `${quote.spoken}, ${chance(quote.buyYes)}`).join(". ")}.` : NO_ODDS;
}

export function oddsAnswer(facts: AccountFacts, text: string, focus: string | null): string {
  const soon = facts.soon ?? [];
  const answer = asksSoon(text) ? soonAnswer(soon, text, symbolIn(text, soon, focus ?? "SOL"), facts.asOf) : null;
  // Those are real, whatever this account pretends.
  if (answer) return facts.pretendPct ? `In the real market: ${answer.charAt(0).toLowerCase()}${answer.slice(1)}` : answer;
  const quotes = facts.odds ?? [];
  const symbol = symbolIn(text, quotes, focus);
  if (!symbol) return NO_ODDS;
  const mine = quotes.filter((quote) => quote.symbol === symbol);
  const now = priceOf(facts, symbol);
  const level = numbersIn(text).find(({ unit, value }) => unit !== "percent" && value > 0)?.value ?? null;
  if (level === null) return aroundThePrice(mine, now, facts.pretendPct !== undefined);
  const down = DOWN.test(text) ? true : UP.test(text) ? false : now !== null ? level < now : null;
  const side = mine.filter((quote) => down === null || quote.down === down);
  const [best] = side.sort((a, b) => Math.abs(a.level - level) - Math.abs(b.level - level) || closesFirst(a, b));
  if (!best) return NO_ODDS;
  const lead = Math.abs(best.level - level) < 1e-9 ? "" : "I don't have a market at that level. The nearest: ";
  if (facts.pretendPct) return `${lead}${capital(best.spoken)}. At your pretend prices that's about ${chance(best.buyYes)}, going by what Jupiter charges for a move that size.`;
  return `${lead}${capital(best.spoken)}. Jupiter's market is at ${price(best.buyYes)} a contract, so traders give it about ${chance(best.buyYes)}.`;
}
