/** "Call me when SOL hits 70", "let me know if my account doubles". */

import { type PriceTarget, priceTarget } from "./amounts";
import { numbersIn } from "./numbers";

export type AlertAsk =
  | { about: "price"; target: PriceTarget }
  | { about: "profit"; up: boolean; usd: number }
  | { about: "equity"; usd: number }
  | { about: "times"; factor: number };

const ASKS = /\b(call|ring|phone|tell|notify|alert|ping|warn|wake|remind|let) me( know)?( up| back)?( again)?,? ?(when|if|once|as soon as|the moment|whenever|in case|before)\b(.*)$/;
const ACCOUNT = /\b(account|balance|equity|capital|money|portfolio|collateral)\b/;

const FACTORS: [RegExp, number][] = [
  [/\b(doubles?|doubled|2 ?x|two ?x|twice|two times|2 times)\b/, 2],
  [/\b(triples?|tripled|3 ?x|three ?x|three times|3 times)\b/, 3],
  [/\b(halves|halved|(lose|lost|loses|down) half|half gone)\b/, 0.5],
];

/** What to ring about; `null` inside means they asked for a call but not for anything we can watch. Undefined: no such request. */
export function alertIn(text: string): AlertAsk | null | undefined {
  const match = ASKS.exec(text);
  if (!match) return undefined;
  const condition = match[6].trim();
  const price = /\bprice\b/.test(condition);
  const factor = FACTORS.find(([pattern]) => pattern.test(condition));
  if (factor && !price) return { about: "times", factor: factor[1] };
  const [number] = numbersIn(condition);
  const moves = /\b(i|im|i am|were|we|my (profit|loss|position|pnl)|profit|loss)\b/.test(condition);
  if (number && number.unit !== "percent" && moves && /\b(up|profit|made|make|making|gain\w*|down|los\w+)\b/.test(condition)) {
    return { about: "profit", up: !/\b(down|los\w+)\b/.test(condition), usd: number.value };
  }
  if (number && number.unit !== "percent" && ACCOUNT.test(condition)) return { about: "equity", usd: number.value };
  const target = priceTarget(condition);
  return target && target.by !== "against" ? { about: "price", target } : null;
}
