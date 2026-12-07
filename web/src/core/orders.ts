/** From "put 100 dollars on bitcoin" to a trade that the account can carry, or the reason it can't. Also from "when it doubles" to a rule. */

import type { AlertAsk } from "./hear/alerts";
import type { MarketMention } from "./hear/market";
import type { OrderAmount, OrderAsk } from "./hear/orders";
import { mostToAdd, outlook, toLots } from "./play/margin";
import { resolveTarget } from "./maths/whatIf";
import { money } from "./speak/numbers";
import * as say from "./speak/orders";
import type { AccountFacts, AlertRule, PositionFacts, Quote, Side } from "./types";

/** When they name their own money but no leverage. */
const USUAL_LEVERAGE = 5;

export type Planned =
  | { plan: say.OrderPlan }
  | { refusal: string }
  /** We know what, but not how much. */
  | { ask: string; wants: { symbol: string; side: Side; leverage: number | null } };

function sizeOf(amount: OrderAmount, quote: Quote, leverage: number, held: PositionFacts | null): number {
  switch (amount.by) {
    case "size":
      return amount.size;
    case "value":
      return amount.usd / quote.price;
    case "stake":
      return (amount.usd * leverage) / quote.price;
    case "share":
      return (held?.size ?? 0) * amount.share;
  }
}

/** `about` is the position the conversation is on, for when no market was named. */
export function planOrder(facts: AccountFacts, { side: asked, amount, leverage }: OrderAsk, mention: MarketMention | null, about: PositionFacts | null): Planned {
  const symbol = mention?.symbol ?? about?.symbol;
  if (!symbol) return { refusal: say.WHICH_MARKET };
  const quote = facts.markets?.find((market) => market.symbol === symbol);
  if (!quote) return { refusal: say.notListed(mention?.name ?? symbol) };
  const held = facts.positions.find((position) => position.symbol === symbol) ?? null;
  const side = asked ?? held?.side ?? "long";
  if (held && held.side !== side) return { refusal: say.otherSide(held) };
  if (leverage && leverage > quote.maxLeverage) return { refusal: say.tooMuchLeverage(quote) };
  if (!amount || (amount.by === "share" && !held)) return { ask: say.howMuch(quote.spoken, side), wants: { symbol, side, leverage } };
  const times = leverage ?? Math.min(USUAL_LEVERAGE, quote.maxLeverage);
  const size = toLots(sizeOf(amount, quote, times, held), quote.decimals);
  if (size <= 0) return { refusal: say.tooSmall(quote) };
  const most = mostToAdd(facts, quote);
  if (size > most) return { refusal: say.tooMuch(most, quote, facts) };
  const stake = amount.by === "stake" ? { usd: amount.usd, leverage: times } : null;
  return { plan: { quote, side, size, stake, after: outlook(facts, quote, side, size) } };
}

/** How the call will start once it's true. */
function newsOf(ask: Exclude<AlertAsk, { about: "price" }>, above: boolean, usd: number): string {
  if (ask.about === "profit") return `You're ${ask.up ? "up" : "down"} ${money(ask.usd)}.`;
  if (ask.about === "equity") return `Your account is ${above ? "up" : "down"} to ${money(usd)}.`;
  return `Your account has ${ask.factor === 2 ? "doubled" : ask.factor === 3 ? "tripled" : "lost half"}.`;
}

/** Null when it can't be watched, "there" when it's true already. */
export function alertRule(facts: AccountFacts, ask: AlertAsk, mention: MarketMention | null, about: PositionFacts | null): AlertRule | "there" | null {
  if (ask.about !== "price") {
    const usd = ask.about === "times" ? facts.equityUsd * ask.factor : ask.about === "equity" ? ask.usd : facts.equityUsd - facts.pnlUsd + (ask.up ? ask.usd : -ask.usd);
    const above = ask.about === "times" ? ask.factor > 1 : ask.about === "equity" ? usd > facts.equityUsd : ask.up;
    if (!(usd > 0)) return null;
    if (above ? facts.equityUsd >= usd : facts.equityUsd <= usd) return "there";
    return { kind: "equity", above, at: usd, said: newsOf(ask, above, usd) };
  }
  const held = mention ? mention.position : about;
  const quote = facts.markets?.find(({ symbol }) => symbol === (mention?.symbol ?? about?.symbol));
  const now = held ? { symbol: held.symbol, spoken: held.spoken, price: held.markPrice, side: held.side } : quote && { ...quote, side: "long" as const };
  if (!now) return null;
  const price = resolveTarget({ markPrice: now.price, side: now.side }, ask.target);
  if (!(price > 0) || Math.abs(price / now.price - 1) < 1e-4) return price > 0 ? "there" : null;
  return { kind: "price", symbol: now.symbol, spoken: now.spoken, above: price > now.price, at: price };
}

/** Whether an alert should ring now. False when its market can't be seen. */
export function alertDue(rule: AlertRule, facts: AccountFacts): boolean {
  if (rule.kind === "news" || rule.kind === "briefing") return false;
  const value =
    rule.kind === "equity"
      ? facts.equityUsd
      : (facts.positions.find(({ symbol }) => symbol === rule.symbol)?.markPrice ?? facts.markets?.find(({ symbol }) => symbol === rule.symbol)?.price);
  return value !== undefined && (rule.above ? value >= rule.at : value <= rule.at);
}
