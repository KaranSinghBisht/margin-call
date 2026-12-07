/** What to call a market out loud: "SOL", "bitcoin", "Tesla", "gold". */

const SAID_DIFFERENTLY = new Map([
  ["BTC", "bitcoin"],
  ["ETH", "ether"],
  ["WTIOIL", "oil"],
  // Currency pairs name both sides, because being long USDJPY is a bet against the yen.
  ["EURUSD", "euro dollar"],
  ["GBPUSD", "pound dollar"],
  ["USDJPY", "dollar yen"],
]);

const COMPANY_WORDS = /,? (inc\.?|corporation|corp\.?|holdings|limited|ltd\.?|group|systems|technolog(y|ies)|and company)(?= |,|$)/gi;

export function spokenName(symbol: string, name?: string | null, assetClass?: string | null): string {
  const special = SAID_DIFFERENTLY.get(symbol);
  if (special) return special;
  // kBONK trades in units of a thousand, so the K has to stay.
  if (/^k[A-Z]/.test(symbol)) return `K ${symbol.slice(1)}`;
  if (!name || assetClass === "crypto" || !assetClass) return symbol;
  if (assetClass === "commodities") return name.toLowerCase();
  const short = name.replace(COMPANY_WORDS, "").replace(COMPANY_WORDS, "").replace(/[^\p{L} &.-]/gu, "").trim();
  const speakable = short.length > 1 && !/\d/.test(name) && short.split(" ").length <= 3;
  return speakable ? short : symbol;
}
