/** What the voice says about buying, shorting and alerts. */

import type { Outlook } from "../play/margin";
import type { AccountFacts, AlertRule, PositionFacts, Quote, Side } from "../types";
import { amount, money, percent, price } from "./numbers";
import { CONFIRM } from "./trading";
import { balance, its, NOTHING_CHANGED, upOrDown } from "./sentences";

/** A trade that the account can carry. */
export interface OrderPlan {
  quote: Quote;
  side: Side;
  size: number;
  /** Set when they said how much of their own money to use. */
  stake: { usd: number; leverage: number } | null;
  after: Outlook;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const away = ({ distancePct }: Pick<Outlook, "distancePct">) => (distancePct === null ? "nowhere near liquidation" : `${percent(distancePct)} from liquidation`);

function described({ quote, side, size, stake, after }: OrderPlan, verb: string): string {
  const worth = money(size * quote.price);
  const paid = stake ? ` It puts ${money(stake.usd)} of your balance behind it, at ${Number(stake.leverage.toFixed(1))} times.` : "";
  const total = after.size > size ? `${side} ${amount(after.size, quote.spoken)}` : side;
  return `${verb} ${amount(size, quote.spoken)} at about ${price(quote.price)}, worth ${worth}.${paid} You'd be ${total}, ${away(after)}.`;
}

/** "That buys 10 SOL at about 61 dollars 70, worth $617. You'd be long 66 SOL, 8.1 percent from liquidation. Press 1 or say yes to confirm." */
export const readBackOrder = (plan: OrderPlan) => `That ${described(plan, plan.side === "long" ? "buys" : "shorts")} ${CONFIRM}`;
export const previewOrder = (plan: OrderPlan) => `That would ${described(plan, plan.side === "long" ? "buy" : "short")}`;

export const doingOrder = (side: Side, size: number, spoken: string) => `Okay. ${side === "long" ? "Buying" : "Shorting"} ${amount(size, spoken)} now.`;

export function orderDone(now: PositionFacts): string {
  const liquidation = now.liquidationPrice === null ? "" : ` Liquidation is at ${price(now.liquidationPrice)}, ${percent(now.distancePct ?? 0)} away.`;
  return `Done. You're ${now.side} ${amount(now.size, now.spoken)} from ${price(now.entryPrice)}.${liquidation}`;
}

export const PRICE_MOVED = "The price has moved since I asked.";
export const WHICH_MARKET = "Which market? Say something like, buy 2 SOL, or put 100 dollars on bitcoin.";
export const howMuch = (spoken: string, side: Side) => `How much ${spoken} do you want to ${side === "long" ? "buy" : "short"}? Say a number, or an amount in dollars.`;
export const notListed = (name: string) => `I can't trade ${name} on this account.`;
export const otherSide = ({ spoken, side }: PositionFacts) => `You have a ${spoken} ${side}. Close that first, and then I can go the other way.`;
export const tooMuch = (most: number, { spoken }: Quote, facts: AccountFacts) =>
  most > 0 ? `That's more than your account can carry. The most I can add is ${amount(most, spoken)}.` : `There's no room left for that. ${balance(facts)}`;
export const tooSmall = ({ spoken }: Quote) => `That's too little ${spoken} to trade.`;
export const tooMuchLeverage = ({ spoken, maxLeverage }: Quote) => `The most leverage Phoenix allows on ${spoken} is ${maxLeverage} times.`;

export const quoted = ({ spoken, price: now }: Quote) => `${capital(spoken)} is at ${price(now)}.`;
export const readyToStart = (facts: AccountFacts) => `You have no open positions. ${balance(facts)} Say something like, buy 2 SOL, or ask me a price.`;

// Alerts

export function alertSet(rule: AlertRule): string {
  if (rule.kind === "news") return rule.said;
  if (rule.kind === "briefing") return "Okay. I'll call you with a briefing.";
  if (rule.kind === "price") return `Okay. I'll call you when ${rule.spoken} gets ${rule.above ? "up" : "down"} to ${price(rule.at)}.`;
  return `Okay. I'll call you when your account is worth ${money(rule.at)}${rule.above ? "" : " or less"}.`;
}

/** The reason, at the start of the call. A price may have come back by the time they pick up, so it isn't said as if it were still there. */
export function alertNews(rule: AlertRule): string {
  if (rule.kind === "price") return `${capital(rule.spoken)} got ${rule.above ? "up" : "down"} to ${price(rule.at)}.`;
  return rule.kind === "briefing" ? `${rule.greeting}.` : rule.said;
}
/** "Your SOL long is up $200." */
export const standing = (position: PositionFacts) => `${capital(its(position))} is ${upOrDown(position.pnlUsd)}.`;
export const YOU_ASKED = "You asked me to call when that happened.";
export const CLOSE_OR_KEEP = "Do you want to close it, cut it in half, or keep it?";
export const NO_ALERTS = "I can't set that up on this line.";
export const BUY_HELP = "Or say buy 2 SOL, or call me when SOL hits a price.";
export const ALERT_UNCLEAR = `I can call you at a price, or when your account is up or down by an amount. ${NOTHING_CHANGED}`;
export const ALERT_FAILED = `I couldn't save that. ${NOTHING_CHANGED}`;
export const ALREADY_THERE = "It's there already.";
