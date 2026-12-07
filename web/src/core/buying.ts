/** The turns of a call that open or grow a position, or set an alert. Only accounts with `markets` can buy. */

import type { Intent } from "./hear/intent";
import type { MarketMention } from "./hear/market";
import { orderAmount, type OrderAsk } from "./hear/orders";
import { alertRule, planOrder } from "./orders";
import { mostToAdd, outlook } from "./play/margin";
import * as say from "./speak/orders";
import { ANYTHING_ELSE, NOTHING_CHANGED } from "./speak/sentences";
import { held, nextPrompt, reply } from "./turn";
import type { AccountFacts, Action, AlertRule, CallState, PositionFacts, TurnInput, TurnOutput } from "./types";
import { briefing } from "./speak/briefing";

type Add = Extract<Action, { kind: "add" }>;
type Asked<K extends Intent["kind"]> = Extract<Intent, { kind: K }>;

/** A price can move this much between the question and the yes before it has to be asked again. */
const PRICE_SLACK = 0.005;

/** Reads an order back, asks how much, or says why not. */
export function proposeOrder({ state, facts }: TurnInput, ask: OrderAsk & { preview?: boolean }, mention: MarketMention | null, about: PositionFacts | null): TurnOutput {
  const planned = planOrder(facts, ask, mention, about);
  if ("refusal" in planned) return reply(state, { say: `${planned.refusal} ${nextPrompt(state, facts)}` });
  if ("ask" in planned) return reply(state, { say: planned.ask, state: { wants: planned.wants } });
  const { plan } = planned;
  if (ask.preview) return reply(state, { say: `${say.previewOrder(plan)} ${nextPrompt(state, facts)}` });
  const pending: Add = { kind: "add", symbol: plan.quote.symbol, side: plan.side, size: plan.size, price: plan.quote.price };
  return reply(state, { say: say.readBackOrder(plan), state: { pending } });
}

/** "Ten", after we asked how much. Null when the sentence has no amount in it. */
export function answerHowMuch(turn: TurnInput, text: string): TurnOutput | null {
  const { wants } = turn.state;
  const amount = wants && orderAmount(text, wants.leverage !== null);
  if (!wants || !amount) return null;
  return proposeOrder(turn, { side: wants.side, leverage: wants.leverage, amount }, { symbol: wants.symbol, name: wants.symbol, position: held(turn.facts, wants.symbol) }, null);
}

/** Says an order again, at today's price. */
export function repeatOrder({ state, facts }: TurnInput, action: Add, first = ""): TurnOutput {
  const quote = facts.markets?.find(({ symbol }) => symbol === action.symbol);
  if (!quote || action.size > mostToAdd(facts, quote)) return reply(state, { say: `${quote ? say.tooMuch(mostToAdd(facts, quote), quote, facts) : say.notListed(action.symbol)} ${nextPrompt(state, facts)}` });
  const plan = { quote, side: action.side, size: action.size, stake: null, after: outlook(facts, quote, action.side, action.size) };
  return reply(state, { say: `${first} ${say.readBackOrder(plan)}`.trim(), state: { pending: { ...action, price: quote.price } } });
}

/** They said yes. Goes ahead unless the price or the account has changed too much since. */
export function performOrder(turn: TurnInput, action: Add): TurnOutput {
  const { state, facts } = turn;
  const quote = facts.markets?.find(({ symbol }) => symbol === action.symbol);
  const other = held(facts, action.symbol);
  if (other && other.side !== action.side) return reply(state, { say: `${say.otherSide(other)} ${nextPrompt(state, facts)}` });
  if (!quote || action.size > mostToAdd(facts, quote)) return repeatOrder(turn, action);
  if (Math.abs(quote.price / action.price - 1) > PRICE_SLACK) return repeatOrder(turn, action, say.PRICE_MOVED);
  return reply(state, { say: say.doingOrder(action.side, action.size, quote.spoken), state: { focus: state.mode === "ask" ? action.symbol : state.focus }, action });
}

/** Alerts need no yes: they can't cost anything. */
export function setAlert({ state, facts }: TurnInput, { ask }: Asked<"alert">, mention: MarketMention | null, about: PositionFacts | null): TurnOutput {
  const tell = (text: string) => reply(state, { say: `${text} ${nextPrompt(state, facts)}` });
  if (facts.source === "replay") return tell(say.NO_ALERTS);
  const rule = ask && alertRule(facts, ask, mention, about);
  if (!rule) return tell(say.ALERT_UNCLEAR);
  if (rule === "there") return tell(say.ALREADY_THERE);
  return reply(state, { say: "Okay.", action: { kind: "alert", rule } });
}

/** The call that an alert asked for. `canTrade` is whether the voice may act on this account. */
export function openAlert(facts: AccountFacts, rule: AlertRule, canTrade: boolean): TurnOutput {
  if (rule.kind === "briefing") {
    const state: CallState = { mode: "ask", focus: facts.positions[0]?.symbol ?? null, pending: null, turns: 0, misses: 0, because: rule };
    return reply(state, { say: `It's Margin Call. ${briefing(facts, rule.greeting)} ${ANYTHING_ELSE}` });
  }
  const about = (rule.kind === "price" && held(facts, rule.symbol)) || [...facts.positions].sort((a, b) => b.notionalUsd - a.notionalUsd)[0] || null;
  const state: CallState = { mode: "ask", focus: about?.symbol ?? null, pending: null, turns: 0, misses: 0, because: rule };
  const next = about && canTrade ? `${say.standing(about)} ${say.CLOSE_OR_KEEP}` : "Ask me anything.";
  const asked = rule.kind === "news" ? "" : ` ${say.YOU_ASKED}`;
  return reply(state, { say: `It's Margin Call. ${say.alertNews(rule)}${asked} ${next}` });
}

/** What to say once an order or an alert has been carried out, or hasn't. */
export function afterBuying(after: AccountFacts | null, action: Add | Extract<Action, { kind: "alert" }>, failed: boolean): string {
  if (action.kind === "alert") return failed ? say.ALERT_FAILED : say.alertSet(action.rule);
  const now = after && held(after, action.symbol);
  return failed || !now ? `That didn't go through. ${NOTHING_CHANGED}` : say.orderDone(now);
}
