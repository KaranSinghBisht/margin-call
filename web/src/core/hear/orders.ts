/** Opening a position or adding to one: "buy 10 more", "go long bitcoin with 100 dollars at 5x", "double it". */

import type { Side } from "../types";
import { numbersIn } from "./numbers";

export type OrderAmount =
  | { by: "size"; size: number }
  | { by: "value"; usd: number } // "buy 500 dollars of SOL"
  | { by: "stake"; usd: number } // "put 100 dollars on SOL": the money behind the position, multiplied by the leverage
  | { by: "share"; share: number }; // of the position: "double it" is 1

export interface OrderAsk {
  /** Null means the side they already have. */
  side: Side | null;
  amount: OrderAmount | null;
  leverage: number | null;
}

const START = "^(?:(?:ok|okay|yes|yeah|so|and|please|then|hey|alright|actually|lets|just|now|can you|could you|will you|would you|i want to|i wanna|id like to|i would like to|go ahead and|do one thing) )*";
const PREAMBLE = new RegExp(START);
const BUYS = new RegExp(
  `${START}(?:(?:buy|bought|long|short|ape|add|double|increase|grow|average down|bet|put|open|enter|start|go|get|pick up|grab|take|place|make)\\b)`,
);
/** "Long" and "short" are also what people call a position, so they only count next to one of these, or as the first word. */
const TAKES_SIDE = new RegExp(`${START}(?:(long|short)\\b|(?:go|open|enter|start|put|place|take|make|get|buy|add|bet)\\b.*?\\b(long|short)\\b)`);
const WANTS_MORE = new RegExp(`${START}(?:buy|add|double|increase|grow|average down|ape|pick up|grab|get (?:me )?(?:some|more|another))\\b`);
const BETS = /\b(?:put|bet|stake)\b.*(?:\bon\b|\b(?:goes|going|will go|go|to go) (?:up|down)\b|\b(?:up|down|rises?|falls?|drops?)\b)/;
/** Money in or out, and orders for another time: none of these is a trade now. "Buy it back" closes a short. */
const NOT_AN_ORDER = /\b(collateral|margin|deposit|withdraw|funds|balance|limit order|stop|take profit|account|wallet|credits?|minutes?|buy (it |them |that )?back|alert|call|position size)\b|\b(when|once|if|until|unless) (it|\w+) (hits?|gets?|goes|drops?|reach\w*|falls?|is)\b/;

const LEVERAGE = /\b(?:at )?((?:\d+(?:\.\d+)?)|(?:(?:twenty|thirty|forty)? ?(?:one|two|three|four|five|six|seven|eight|nine)?|ten|eleven|twelve|fifteen)) ?(?:x|times)\b(?: leverage)?/;

/** Takes "5x" out of the sentence, so it can't be mistaken for the amount. */
function splitLeverage(text: string): { rest: string; leverage: number | null } {
  const match = LEVERAGE.exec(text);
  const value = match && numbersIn(match[1])[0]?.value;
  return value ? { rest: text.replace(match[0], " ").replace(/\s+/g, " "), leverage: value } : { rest: text, leverage: null };
}

/** The amount on its own, also as the answer to "how much?". */
export function orderAmount(text: string, staked = false): OrderAmount | null {
  if (/\bdouble\b/.test(text)) return { by: "share", share: 1 };
  const [number] = numbersIn(text);
  if (number && number.value > 0) {
    if (number.unit === "percent") return { by: "share", share: number.value / 100 };
    if (number.unit === "dollars" || /\b(bucks|usd|usdc|worth)\b/.test(text)) return { by: staked ? "stake" : "value", usd: number.value };
    return { by: "size", size: number.value };
  }
  if (/\bhalf (again|more|as much)\b/.test(text)) return { by: "share", share: 0.5 };
  return /\b(another|an?|one) (sol|solana|bitcoin|btc|eth|ether|ethereum)\b/.test(text) ? { by: "size", size: 1 } : null;
}

function sideIn(text: string): Side | null {
  const named = TAKES_SIDE.exec(text);
  if (named) return (named[1] ?? named[2]) as Side;
  if (BETS.test(text)) return /\b(down|falls?|drops?|against)\b/.test(text) ? "short" : "long";
  return null;
}

/** An order to open or add, or null. `preview` sentences ("what if I bought 10 more") are for the caller to keep apart. */
export function orderIn(text: string): OrderAsk | null {
  if (NOT_AN_ORDER.test(text) || !BUYS.test(text)) return null;
  // "Do one thing, buy 10 more": the amount comes after the verb.
  const { rest, leverage } = splitLeverage(text.replace(PREAMBLE, ""));
  const side = sideIn(rest);
  if (!side && !WANTS_MORE.test(rest)) return null;
  const staked = leverage !== null || BETS.test(rest) || /\b(with|using|put|stake|bet)\b/.test(rest);
  return { side, amount: orderAmount(rest, staked), leverage };
}
