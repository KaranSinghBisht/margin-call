/** Questions: which sentence answers which intent. Nothing in here can trade. */

import type { Intent } from "./hear/intent";
import { betsSummary } from "./bets/speak";
import { resolveTarget, whatIf } from "./maths/whatIf";
import * as say from "./speak/sentences";
import { BUY_HELP } from "./speak/orders";
import * as trade from "./speak/trading";
import type { AccountFacts, PositionFacts, Scope } from "./types";

export interface Question {
  facts: AccountFacts;
  scope: Scope;
  /** The position it is about: named, focused or nearest to liquidation. */
  position: PositionFacts | null;
  /** The caller named the market, so answer about that one and not the whole account. */
  named: boolean;
}

/** Answers that don't depend on one position. */
function aboutAccount(kind: Intent["kind"], { facts, scope, position }: Question): string | null {
  switch (kind) {
    case "help":
      return facts.markets ? `${say.help(scope)} ${BUY_HELP}` : say.help(scope);
    case "whoAreYou":
      return say.NOT_A_PERSON;
    case "balance":
      return say.balance(facts);
    case "positions":
      return say.positionList(facts);
    case "bets":
      return betsSummary(facts);
    case "leverage":
      return facts.positions.length ? say.leverage(facts) : say.noPositions(facts);
    case "advice":
      return say.noAdvice(position);
    case "howToCut":
      return scope === "none" ? trade.CANT_TRADE : trade.HOW_TO_CUT;
    case "cantDo":
      return scope === "none" ? trade.CANT_TRADE : trade.ONLY_SMALLER;
    case "laterOrder":
      return scope === "none" ? trade.CANT_TRADE : trade.ONLY_NOW;
    default:
      return null;
  }
}

function aboutPosition(intent: Intent, position: PositionFacts, { facts, named }: Question): string | null {
  const wholeAccount = facts.positions.length > 1 && !named;
  switch (intent.kind) {
    case "summary":
      return named ? say.positionSummary(position) : say.summary(facts);
    case "pnl":
      return wholeAccount ? say.accountPnl(facts) : say.positionPnl(position);
    case "price":
      return say.marketPrice(position);
    case "distance":
      return say.distance(position);
    case "entry":
      return say.entry(position);
    case "size":
      return say.size(position);
    case "funding":
      return say.funding(position);
    case "stopLoss":
      return say.stopLoss(position);
    case "whatIf":
      return say.whatIfAnswer(position, whatIf(position, resolveTarget(position, intent.target)));
    default:
      return null;
  }
}

/** The spoken answer, or null if the intent isn't a question. */
export function answerQuestion(intent: Intent, question: Question): string | null {
  const general = aboutAccount(intent.kind, question);
  if (general) return general;
  return question.position ? aboutPosition(intent, question.position, question) : null;
}
