/** The call, as a pure state machine. Same facts, state and input always give the same answer. */

import { answerQuestion } from "./answers";
import { oddsAnswer } from "./bets/odds";
import { asksSoon } from "./bets/soon";
import { coverOffer } from "./bets/speak";
import { afterCover, afterHold, offerCover } from "./bets/offer";
import { afterBuying, answerHowMuch, openAlert, performOrder, proposeOrder, repeatOrder, setAlert } from "./buying";
import type { CutAmount } from "./hear/amounts";
import { classify, normalize, spokenKey, wantsExplaining, type Intent } from "./hear/intent";
import { marketIn } from "./hear/market";
import { quoted, readyToStart } from "./speak/orders";
import * as say from "./speak/sentences";
import * as trade from "./speak/trading";
import { held, nextPrompt, reply } from "./turn";
import { afterUpdates, setUpdates } from "./updates";
import { DEFAULT_CALL_LINE_PCT, DEFAULT_HOLD_MINUTES, signedSize } from "./types";
import type { AccountFacts, Action, ActionProblem, CallState, PositionFacts, PositionScope, Scope, TurnInput, TurnOutput } from "./types";

/** Starts a call. `scope` decides whether a ring offers the keys; by default it does, unless the position is still outside `callLinePct`. */
export function openCall(facts: AccountFacts, mode: CallState["mode"], focus?: string, scope: Scope = "danger", callLinePct?: number): TurnOutput {
  const nearest = facts.positions[0]?.symbol ?? null;
  const state: CallState = { mode, focus: focus ?? nearest, pending: null, turns: 0, misses: 0 };
  if (mode === "ask" && nearest === null && facts.markets) return reply(state, { say: `${say.NAME} ${readyToStart(facts)}` });
  if (mode === "ask") return reply(state, { say: say.askOpening(facts), end: facts.positions.length === 0 });
  state.warning = state.focus ?? undefined;
  const position = held(facts, state.focus);
  if (!position) return reply(state, { say: say.ringWithoutPosition(facts), state: { mode: "ask", focus: nearest }, end: nearest === null });
  if (scope === "danger" && callLinePct !== undefined && !inside(position, callLinePct)) {
    return reply(state, { say: say.earlyOpening(position, callLinePct), state: { mode: "ask" } });
  }
  // Without a guard the opening doesn't offer the keys, so the rest is an ordinary call.
  const keys: Partial<CallState> = scope === "none" ? { mode: "ask" } : { offered: { symbol: position.symbol, agreed: signedSize(position) } };
  return reply(state, { say: say.ringOpening(position, scope), state: keys });
}

/** A position got into danger while they were talking about something else. The warning takes the place of the answer. `dropped`: a trade was waiting for a yes. */
export function breakIn(facts: AccountFacts, state: CallState, symbol: string, { scope, callLinePct }: PositionScope, dropped = false): TurnOutput {
  const warning = openCall(facts, "ring", symbol, scope, callLinePct);
  return { ...warning, say: `${dropped ? `${say.NOTHING_CHANGED} ` : ""}${warning.say.replace(say.NAME, say.BREAKING_IN)}`, state: { ...warning.state, turns: state.turns, known: [...(state.known ?? []), symbol] } };
}

/** Says from the start what the call is about, for someone who has only just come to the phone. */
function startOver(turn: TurnInput, misses = 0): TurnOutput {
  const { state, facts, scopes } = turn;
  const { warning } = state;
  const { scope, callLinePct } = (warning && scopes?.[warning]) || turn;
  const opening = warning ? openCall(facts, "ring", warning, scope, callLinePct) : state.because ? openAlert(facts, state.because, scope !== "none") : openCall(facts, "ask");
  const words = state.practice ? `${say.PRACTICE} ${opening.say}` : opening.say;
  return { ...opening, say: words, state: { ...state, ...opening.state, turns: state.turns, misses } };
}

/** Handles one key press, sentence or silence. */
export function takeTurn(input: TurnInput): TurnOutput {
  const turn = { ...input, state: { ...input.state, turns: input.state.turns + 1 } };
  const key = input.digits?.replace(/[^0-9]/g, "").charAt(0);
  if (key) return keyPress(turn, key);
  const text = normalize(input.heard ?? "");
  if (!text) return silence(turn);
  return turn.state.pending ? confirmation(turn, turn.state.pending, text) : spoken(turn, text);
}

/** What to say once an action has finished. Pass `problem` when it didn't end in a plain success. */
export function afterAction(
  before: Pick<AccountFacts, "positions">,
  after: AccountFacts | null,
  action: Action,
  state: CallState,
  problem?: ActionProblem,
): TurnOutput {
  // One silent turn after this ends the call, because the job is done.
  const finish = (text: string, end = false) =>
    reply(state, { say: end ? text : `${text} ${say.ANYTHING_ELSE}`, state: { mode: "ask", misses: 1, warning: undefined }, end });
  if (action.kind === "add" || action.kind === "alert") return finish(afterBuying(after, action, problem !== undefined));
  if (action.kind === "updates") return afterUpdates(after ?? before, action, state, problem !== undefined);
  if (action.kind === "cover") return finish(afterCover(action.cover, action.usd, problem !== undefined));
  if (problem === "stale" && after) return finish(trade.guardActedFirst(held(after, action.kind === "cut" ? action.symbol : state.focus), action.kind));
  // Only promise to leave it alone when the guard is certainly paused.
  if (action.kind === "hold") return problem ? finish(problem === "unsure" ? trade.HOLD_UNSURE : trade.HOLD_FAILED) : afterHold(after, action.minutes, state);
  if (problem === "failed") return finish(trade.FAILED);
  if (problem === "moved") return finish(trade.MOVED_AWAY);
  if (problem === "closed") return finish(trade.ALREADY_CLOSED);
  if (problem === "changed") return finish(trade.CHANGED_FIRST);
  if (problem === "lagging") return finish(trade.DONE_NO_NUMBERS);
  const was = held(before, action.symbol);
  const now = after && held(after, action.symbol);
  if (problem || !after || !was || (now && now.size >= was.size)) return finish(trade.UNSURE, true);
  return finish(trade.cutDone(was, now, after, action.bps));
}

/** Ends a call that has run out of time, after its last answer. */
export function outOfTime(output: TurnOutput): TurnOutput {
  if (output.end) return output;
  // Without its question, a trade that was read back would sound like one that was made.
  if (output.state.pending) {
    return { ...output, say: `${say.NO_TIME_TO_CONFIRM} ${say.OUT_OF_TIME}`, state: { ...output.state, pending: null }, end: true };
  }
  return { ...output, say: `${say.withoutPrompts(output.say.replace(trade.OFFER_HOLD, ""))} ${say.OUT_OF_TIME}`.trim(), end: true };
}

/** Answers one typed question, without a call around it. It never trades. `say` is null when the rules have no answer. A model may have a better one. */
export function quickAnswer(question: string, facts: AccountFacts): { say: string | null; needsModel: boolean } {
  const state: CallState = { mode: "ask", focus: facts.positions[0]?.symbol ?? null, pending: null, turns: 1, misses: 0 };
  const turn = takeTurn({ facts, state, heard: question, digits: null, scope: "none" });
  const { needsModel } = turn;
  if (turn.action || turn.state.pending || turn.say.startsWith(say.DIDNT_CATCH)) return { say: null, needsModel };
  return { say: turn.say.replace(say.ANYTHING_ELSE, "").trim(), needsModel };
}

/** Goes after an answer from elsewhere, such as a model. With the facts, a ring's keys name their position again. */
export function menu(state: CallState, facts?: AccountFacts): string {
  if (facts) return ` ${nextPrompt(state, facts)}`;
  return ` ${state.mode === "ring" ? say.CHOICES : say.ANYTHING_ELSE}`;
}

/** Voicemail, switchboards and call screeners say these too, at any point in a call: "Thank you. Goodbye." */
const MAYBE_A_MACHINE = new Set<Intent["kind"]>(["unknown", "present", "voicemail", "screener", "pause", "hold", "goodbye", "thanks", "repeat", "help", "whoAreYou"]);

/** True when a person certainly took part. If in doubt it's false, because a second call does less harm than silence. */
export function tookPart({ heard, digits }: Pick<TurnInput, "heard" | "digits">): boolean {
  if (digits) return true;
  const text = normalize(heard ?? "");
  return text !== "" && (spokenKey(text) !== null || !MAYBE_A_MACHINE.has(classify(text).kind));
}

const LONGEST_NOISE = 4;
const OUR_MENU = /\b(1|one) to cut\b|\b(2|two) to close\b|\b(3|three) to hold\b|\bpercent from liquidation\b/;

/** Means nothing and is too short to be a question, like a cough or the tone of a key. Or it's our own menu coming back from the speaker. */
export function isNoise(heard: string): boolean {
  const text = normalize(heard);
  if (OUR_MENU.test(text)) return true;
  return text.split(" ").length <= LONGEST_NOISE && spokenKey(text) === null && classify(text).kind === "unknown";
}

/** Would this key do to a ring's menu what is already waiting for a yes? Then it doesn't matter which of the two it answers. */
export function keyAgrees({ pending, ...state }: CallState, key: string): boolean {
  const action = keyAction({ ...state, pending: null }, key);
  return pending?.kind === "cut" && action?.kind === "cut" && pending.symbol === action.symbol && pending.bps === action.bps;
}

const isReal = ({ source }: AccountFacts) => source === "live";

function keyPress(turn: TurnInput, key: string): TurnOutput {
  const { state, facts } = turn;
  if (state.pending) {
    if (key === (isReal(facts) ? "9" : "1")) return perform(turn, state.pending);
    // With real money, a ring's own key still works if it means the same trade. Any other could be a habit from play money, or an answer
    // to the menu before an echo of it made us ask this. Nobody can tell, so it changes nothing and the menu is read again.
    if (isReal(facts) && state.mode === "ring" && keyAgrees(state, key)) return ringKey({ ...turn, state: { ...state, pending: null } }, key);
    return reply(state, { say: `Okay. ${say.NOTHING_CHANGED} ${nextPrompt(state, facts)}` });
  }
  if (state.mode === "ring") return ringKey(turn, key);
  const intents: Record<string, Intent> = { "1": { kind: "summary" }, "2": { kind: "distance" }, "3": { kind: "price" } };
  return respond(turn, intents[key] ?? { kind: "help" }, null);
}

/** In a ring the prompt just said what the keys do, so they act at once, and only on the position it named. */
function ringKey(turn: TurnInput, key: string): TurnOutput {
  const action = keyAction(turn.state, key);
  if (action) return perform(turn, action);
  return reply(turn.state, { say: nextPrompt(turn.state, turn.facts, held(turn.facts, turn.state.focus)) });
}

function keyAction(state: CallState, key: string): Action | null {
  if (key === "3") return { kind: "hold", minutes: DEFAULT_HOLD_MINUTES };
  if (!state.focus || (key !== "1" && key !== "2")) return null;
  const agreed = state.offered?.symbol === state.focus ? state.offered.agreed : undefined;
  return { kind: "cut", symbol: state.focus, bps: key === "1" ? 5000 : 10_000, agreed };
}

function silence(turn: TurnInput): TurnOutput {
  const { state, facts } = turn;
  const misses = state.misses + 1;
  const ring = state.mode === "ring";
  if (state.misses < 0 && !state.pending) return startOver(turn, misses);
  if (misses >= 2) return reply(state, { say: ring ? say.HEARD_NOTHING : `${state.pending ? `${say.NOTHING_CHANGED} ` : ""}${say.BYE}`, state: { misses }, end: true });
  const prompt = ring ? nextPrompt(state, facts, held(facts, state.focus)) : say.ASK_ANYTHING;
  return reply(state, { say: `${state.pending ? say.NOTHING_CHANGED : say.STILL_THERE} ${prompt}`, state: { misses } });
}

const YES = /\b(yes|yeah|yep|yup|yea|confirm|confirmed|do it|go ahead)\b/;
const ONLY_YES = /^((yes|yeah|yep|yup|yea|confirm|confirmed|do it|go ahead|please|ok|okay|sure|definitely|absolutely|thats right|correct|now|thanks|thank you)\s?)+$/;

/** Could this confirm a trade? Only for asking again when it came too early. `confirmation` decides. */
export function soundsLikeYes({ heard, digits }: Pick<TurnInput, "heard" | "digits">): boolean {
  const text = normalize(heard ?? "");
  return digits?.trim().startsWith("1") || spokenKey(text) === 1 || YES.test(text);
}

/** Someone said yes to a trade with real money, or our own question came back as an echo. Asked twice at most, or an echo could go on forever. */
function askForKey({ state, facts }: TurnInput, pending: Action): TurnOutput {
  const asks = (state.asks ?? 0) + 1;
  if (asks > 2) return reply(state, { say: `${say.NOTHING_CHANGED} ${nextPrompt(state, facts)}` });
  return reply(state, { say: trade.NEEDS_THE_KEY, state: { pending, asks } });
}

/** Only a clear yes goes ahead. Anything else leaves the position alone and says so. */
function confirmation(turn: TurnInput, pending: Action, text: string): TurnOutput {
  const { state, facts } = turn;
  if (spokenKey(text) === 1 || (YES.test(text) && (ONLY_YES.test(text) || repeatsTrade(turn, pending, text)))) return isReal(facts) ? askForKey(turn, pending) : perform(turn, pending);
  const intent = classify(text);
  const unchanged = (sentence: string) => reply(state, { say: `${sentence} ${nextPrompt(state, facts)}` });
  switch (intent.kind) {
    case "repeat":
      return propose(turn, pending);
    case "cut":
    case "order":
    case "alert":
    case "updates":
    case "hold":
      return spoken(turn, text);
    case "goodbye": {
      const ringing = state.mode === "ring" ? held(facts, state.focus) : null;
      return ringing ? leaveIt(turn, ringing, true) : reply(state, { say: `Okay. ${say.NOTHING_CHANGED} Bye.`, end: true });
    }
    case "leave":
    case "pause":
      return unchanged(`Okay. ${say.NOTHING_CHANGED}`);
    case "unknown":
    case "thanks":
    case "present":
    case "voicemail":
    case "screener":
      // With real money no word can confirm, so a noise doesn't have to cancel either.
      return isReal(facts) ? askForKey(turn, pending) : unchanged(trade.NOT_A_CLEAR_YES);
    default: {
      const answered = spoken(turn, text);
      // That nothing was changed has to be said, so a model can't replace this answer.
      return { ...answered, say: `${say.NOTHING_CHANGED} ${answered.say}`, needsModel: false };
    }
  }
}

/** "Yes, cut it in half" confirms a half of the same position, but "yes, close it" doesn't. "Yes, hold it" confirms any hold. */
function repeatsTrade(turn: TurnInput, pending: Action, text: string): boolean {
  const intent = classify(text);
  if (pending.kind === "hold") return intent.kind === "hold" && (intent.minutes === pending.minutes || !/\b(hours?|hrs?|minutes?|mins?)\b/.test(text));
  if (pending.kind === "add") return intent.kind === "order" && samePlan(turn, pending, text);
  if (pending.kind !== "cut" || intent.kind !== "cut") return false;
  const named = marketIn(text, turn.facts);
  const position = named ? named.position : held(turn.facts, pending.symbol);
  return position?.symbol === pending.symbol && plan(position, intent.amount).bps === pending.bps;
}

/** "Yes, buy it" names nothing new. "Yes, buy 20" does, unless 20 is what we read back. */
function samePlan(turn: TurnInput, pending: Extract<Action, { kind: "add" }>, text: string): boolean {
  const intent = classify(text.replace(YES, "").trim());
  if (intent.kind !== "order" || !intent.amount) return intent.kind === "order" || /\bbuy (it|them|that)\b/.test(text);
  const again = proposeOrder(turn, intent, marketIn(text, turn.facts), held(turn.facts, pending.symbol)).state.pending;
  return again?.kind === "add" && again.symbol === pending.symbol && again.side === pending.side && again.size === pending.size;
}

/** What they meant. An alert asks whether to keep the position, so "keep it" is a no there, not a hold, which would also pause the automatic cut. */
const meant = (state: CallState, text: string): Intent => (state.because && KEEP.test(text) ? { kind: "leave" } : classify(text));

const ANSWERS = new Set<Intent["kind"]>(["leave", "thanks", "goodbye"]);

/** An alert or a briefing that was heard: "keep it" and "okay, thanks" end it, and it mustn't ring again. */
export const answersAlert = (state: CallState, heard: string | null): boolean => {
  if (state.because === undefined || heard === null) return false;
  const { kind } = meant(state, normalize(heard));
  // A voicemail greeting can end in a goodbye as well, but nobody says that first.
  return ANSWERS.has(kind) && !(kind === "goodbye" && state.turns === 0);
};

const KEEP = /^((ok|okay|no|yes|just|ill|lets) )*keep (it|them|that|the position)( open| running| going)?( please| thanks)?$/;

function spoken(turn: TurnInput, text: string): TurnOutput {
  const { state, facts } = turn;
  const amount = state.wants && answerHowMuch(turn, text);
  if (amount) return amount;
  const key = state.mode === "ring" ? spokenKey(text) : null;
  const choice = key && keyAction(state, String(key));
  if (choice) return propose(turn, choice);
  const intent = meant(state, text);
  const mention = marketIn(text, facts);
  if (mention && !mention.position && !ABOUT_NOBODY.has(intent.kind)) {
    const quote = facts.markets?.find(({ symbol }) => symbol === mention.symbol);
    if (quote && intent.kind !== "cut" && intent.kind !== "cutPreview") return reply(state, { say: `${quoted(quote)} ${nextPrompt(state, facts)}` });
    return reply(state, { say: `${say.notHeld(mention.name, facts)} ${nextPrompt(state, facts)}` });
  }
  if (intent.kind === "order" && facts.markets) return proposeOrder(turn, intent, mention, held(facts, state.focus) ?? facts.positions[0] ?? null);
  if (intent.kind === "updates") return setUpdates(turn, intent.every);
  if (intent.kind === "alert") return setAlert(turn, intent, mention, held(facts, state.focus) ?? facts.positions[0] ?? null);
  return respond(turn, intent, mention?.position ?? null, text);
}

/** Intents that mean the same whichever market is mentioned. */
const ABOUT_NOBODY = new Set<Intent["kind"]>([
  "whoAreYou", "balance", "positions", "bets", "odds", "leverage", "help", "repeat", "leave", "pause", "present", "voicemail", "screener", "goodbye", "thanks", "advice", "cantDo", "order", "alert", "updates", "unknown",
]);

function respond(turn: TurnInput, intent: Intent, named: PositionFacts | null, text = ""): TurnOutput {
  const { facts, scope } = turn;
  const position = named ?? held(facts, turn.state.focus) ?? facts.positions[0] ?? null;
  // A ring stays about the position it rang for, so the keys can't slide onto another market.
  const state = turn.state.mode === "ask" && named ? { ...turn.state, focus: named.symbol } : turn.state;
  const tell = (sentence: string) => reply(state, { say: `${sentence} ${nextPrompt(state, facts, position)}` });
  if (intent.kind === "cover") return offerCover({ ...turn, state }, position);
  if (intent.kind === "odds") return tell(oddsAnswer(facts, text, position?.symbol ?? null));
  if (intent.kind === "advice" && asksSoon(text)) {
    // We never predict. What traders pay for it is a fact.
    const soon = oddsAnswer(facts, text, position?.symbol ?? null);
    if (soon.startsWith("On World")) return tell(`${say.NO_PREDICTIONS} ${soon}`);
  }
  // Opening and adding only work where the account has markets to buy, which was handled before.
  const answer = answerQuestion(intent.kind === "order" ? { kind: "cantDo" } : intent, { facts, scope, position, named: named !== null });
  // The number is the plain answer, in case no model can explain it.
  if (answer) return { ...tell(answer), needsModel: wantsExplaining(text, intent) };
  // While we wait to be put through, this is either the machine again or someone who hasn't heard what it's about.
  if (state.screened && state.misses < 0 && (intent.kind === "unknown" || intent.kind === "thanks")) return startOver(turn, state.misses);
  if (intent.kind === "unknown") return { ...tell(say.DIDNT_CATCH), needsModel: true };
  const manners = mind({ ...turn, state }, intent.kind);
  if (manners) return manners;
  if (intent.kind === "hold") return propose({ ...turn, state }, { kind: "hold", minutes: intent.minutes }, intent.capped ? trade.HOLD_LIMIT : "");
  if (!position) return tell(say.noPositions(facts));
  if (intent.kind === "cutPreview") return tell(trade.preview(plan(position, intent.amount)));
  if (intent.kind !== "cut") return tell(say.summary(facts));
  const everything = facts.positions.length > 1 && /\b(everything|both|all (my|of my|the|of the) positions|all of them)\b/.test(text);
  return propose(turn, { kind: "cut", symbol: position.symbol, bps: plan(position, intent.amount).bps }, everything ? trade.ONE_AT_A_TIME : "");
}

/** "Hello?" in the middle of a call is someone new on the line. "Yes" isn't. */
const justArrived = ({ heard }: TurnInput) => /\b(hello|hi|hey|who|whos)\b/.test(normalize(heard ?? ""));

/** Greetings, pauses, repeats, goodbyes and machines. */
function mind(turn: TurnInput, kind: Intent["kind"]): TurnOutput | null {
  const { state, facts, scope } = turn;
  const ringing = state.mode === "ring" ? held(facts, state.focus) : null;
  const warned = state.practice || !state.warning ? null : (held(facts, state.warning) ?? "gone");
  switch (kind) {
    case "goodbye":
    case "leave":
      return ringing ? leaveIt(turn, ringing, kind === "goodbye") : reply(state, { say: `Okay. ${say.BYE}`, end: true });
    case "thanks":
      return ringing ? reply(state, { say: say.CHOICES }) : reply(state, { say: `Okay. ${say.BYE}`, end: true });
    case "pause":
      // "Hold, please" could be meant for the position.
      return reply(state, { say: ringing && !state.screened ? `${say.PAUSED} ${trade.OFFER_HOLD}` : say.PAUSED, state: { misses: -1 } });
    case "present":
      if (!ringing && state.turns > 1 && !state.screened && !(state.warning && justArrived(turn))) return reply(state, { say: say.GO_AHEAD });
      return startOver({ ...turn, state: { ...state, screened: false } });
    case "screener":
      return reply(state, { say: say.putMeThrough(warned), state: { misses: -1, screened: true } });
    case "repeat":
      return reply(state, { say: ringing ? say.ringOpening(ringing, scope) : `${say.summary(facts)} ${say.ANYTHING_ELSE}` });
    case "voicemail":
      if (state.turns > 1 && !state.screened) return { ...reply(state, { say: `${say.DIDNT_CATCH} ${nextPrompt(state, facts)}` }), needsModel: true };
      return reply(state, { say: say.voicemail(warned), end: true });
    default:
      return null;
  }
}

/** They don't want a cut. That doesn't stop the guard's own cut later, so say so, and offer the one thing that does. */
function leaveIt(turn: TurnInput, position: PositionFacts, leaving: boolean): TurnOutput {
  const { actLinePct } = turn.scopes?.[position.symbol] ?? turn;
  const answer = `Okay. ${say.NOTHING_CHANGED}${actLinePct === undefined ? "" : ` ${trade.guardStillActs(actLinePct)}`}`;
  if (actLinePct === undefined || leaving || turn.state.misses > 0) return reply(turn.state, { say: `${answer} ${say.BYE}`, end: true });
  return reply(turn.state, { say: `${answer} ${trade.OFFER_HOLD}`, state: { misses: 1 } });
}

/** Reads a spoken trade or hold back and waits for a clear yes. A machine can say "please hold", but it won't say yes. */
function propose(turn: TurnInput, action: Action, first = ""): TurnOutput {
  if (action.kind === "add") return repeatOrder(turn, action, first);
  const inMoney = (question: string) => (isReal(turn.facts) ? question.replace(trade.CONFIRM, trade.CONFIRM_REAL) : question);
  const ask = (question: string, pending: Action) => reply(turn.state, { say: `${first} ${inMoney(question)}`.trim(), state: { pending } });
  if (action.kind === "cover") return ask(coverOffer(action.cover, action.usd), action);
  if (action.kind !== "cut") return action.kind === "hold" ? ask(trade.readBackHold(action.minutes), action) : reply(turn.state, { say: "Okay.", action });
  const position = held(turn.facts, action.symbol);
  const refusal = position ? refuse(turn, position) : alreadyClosed(turn);
  if (refusal || !position) return refusal ?? alreadyClosed(turn);
  return ask(trade.readBack(plan(position, { by: "bps", bps: action.bps })), { ...action, agreed: signedSize(position) });
}

function perform(turn: TurnInput, action: Action): TurnOutput {
  if (action.kind === "add") return performOrder(turn, action);
  if (action.kind !== "cut") return reply(turn.state, { say: trade.doing(action, null), action });
  const position = held(turn.facts, action.symbol);
  if (!position) return alreadyClosed(turn);
  const now = signedSize(position);
  const { agreed = now } = action;
  // They agreed to a share of another position, so read it back as it is now.
  if (!isWithin(now, agreed)) return propose(turn, action, trade.CHANGED);
  return refuse(turn, position) ?? reply(turn.state, { say: trade.doing(action, position), action: { ...action, agreed } });
}

/** On the same side and no larger. The guard has the same rule on-chain. */
const isWithin = (now: number, agreed: number) => Math.sign(now) === Math.sign(agreed) && Math.abs(now) <= Math.abs(agreed);

const alreadyClosed = (turn: TurnInput) => reply(turn.state, { say: `${trade.ALREADY_CLOSED} ${say.ANYTHING_ELSE}`, state: { mode: "ask" } });

/** The API's distance can trail the chain a little. Inside this slack, let the guard decide. */
const LINE_SLACK = 1.05;
const inside = ({ distancePct }: PositionFacts, linePct: number) => distancePct !== null && distancePct <= linePct * LINE_SLACK;

/** Why a cut isn't allowed right now, or null if it is. The guard checks again on-chain. */
function refuse(turn: TurnInput, position: PositionFacts): TurnOutput | null {
  const { scope, callLinePct: line = DEFAULT_CALL_LINE_PCT } = turn.scopes?.[position.symbol] ?? turn;
  if (scope === "anytime") return null;
  if (scope === "danger" && inside(position, line)) return null;
  const reason = scope === "none" ? trade.CANT_TRADE : trade.onlyInDanger(position, line);
  return reply(turn.state, { say: `${reason} ${say.ANYTHING_ELSE}`, state: { mode: "ask" } });
}

/** Turns "half", "20 SOL" or "500 dollars" into a share of the position, rounded up like the guard does. */
function plan(position: PositionFacts, amount: CutAmount): trade.CutPlan {
  const share = amount.by === "size" ? amount.size / position.size : amount.by === "usd" ? amount.usd / position.notionalUsd : amount.bps / 10_000;
  const bps = Math.max(1, Math.min(10_000, Math.ceil(share * 10_000 - 1e-6)));
  return { position, bps, size: (position.size * bps) / 10_000 };
}
