/** Which market a sentence is about. */

import { ownTicker } from "../names";
import type { AccountFacts, PositionFacts } from "../types";

/** Other names people say for popular markets. Held positions also match their own symbol and spoken name. */
export const ALIASES: ReadonlyMap<string, string[]> = new Map<string, string[]>([
  ["SOL", ["sol", "solana", "soul"]],
  ["BTC", ["btc", "bitcoin", "bit coin"]],
  ["ETH", ["eth", "ethereum", "ether"]],
  ["DOGE", ["doge", "dogecoin"]],
  ["XRP", ["xrp", "ripple"]],
  ["BNB", ["bnb"]],
  ["HYPE", ["hyperliquid"]],
  ["SUI", ["sui"]],
  ["JUP", ["jupiter"]],
  ["kBONK", ["bonk"]],
  ["kPEPE", ["pepe"]],
  ["GOLD", ["gold"]],
  ["SILVER", ["silver"]],
  ["WTIOIL", ["oil", "crude"]],
  ["TSLA", ["tesla"]],
  ["NVDA", ["nvidia"]],
  ["AAPL", ["apple"]],
  ["SPY", ["spy", "s and p"]],
  ["QQQ", ["qqq", "nasdaq"]],
]);

/** Tickers that are ordinary words, so only their spoken name counts as a mention. */
const COMMON_WORDS = new Set([
  "open", "link", "near", "met", "net", "arm", "coin", "snow", "hype", "pump", "chip", "ore", "ray", "meta", "mega",
  "render", "bp", "mu", "ant", "lit", "uni", "arb", "fil", "ada", "mon", "orca", "pearl", "pons", "shaz", "now", "all",
]);

function namesFor(position: PositionFacts): string[] {
  const ticker = ownTicker(position) ?? "";
  const names = new Set([...(ALIASES.get(ticker) ?? []), position.spoken.toLowerCase()]);
  if (!COMMON_WORDS.has(ticker.toLowerCase())) names.add(ticker.toLowerCase());
  return [...names].filter((name) => name.length > 1);
}

function mentions(text: string, name: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(text);
}

const longest = (names: string[]) => Math.max(0, ...names.map((name) => name.length));

export interface MarketMention {
  /** The held position, when there is one. The longest name wins, so "isolated SOL" isn't taken for "SOL". */
  position: PositionFacts | null;
  /** The market's name, for "you don't have a ... position". */
  name: string;
  /** Its ticker on Phoenix. */
  symbol: string;
}

/** The market named in the text, held or not. */
export function marketIn(text: string, facts: AccountFacts): MarketMention | null {
  const held = facts.positions
    .map((position) => ({ position, length: longest(namesFor(position).filter((name) => mentions(text, name))) }))
    .filter(({ length }) => length > 0)
    .sort((a, b) => b.length - a.length)[0];
  if (held) return { position: held.position, name: held.position.spoken, symbol: held.position.symbol };
  for (const [symbol, names] of ALIASES) {
    if (names.some((name) => mentions(text, name))) return { position: null, name: names[0].toUpperCase(), symbol };
  }
  return null;
}
