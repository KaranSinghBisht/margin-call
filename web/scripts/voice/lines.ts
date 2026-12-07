/**
 * Lists every sentence the practice calls can say, so they can be recorded in one voice. It runs the real call code
 * against the recorded night, the same way the page does. Prints JSON: ["sentence", ...]
 *
 *   pnpm exec tsx scripts/voice/lines.ts > lines.json
 */

import { type AccountFacts, type Action, afterAction, type CallState, menu, openCall, type Scope, takeTurn } from "@/core";
import { toSentences } from "@/ui/call/sentences";
import { NIGHT_END } from "@/ui/night/night-data";
import { ACCOUNT, askedCut, CALL_AT, type Choice, cutOf, factsAt, notRecorded, ONE_TRADE, pointAfter } from "@/ui/night/replay";

const QUESTIONS = [
  "How am I doing?", "How is SOL doing?", "How much am I down?", "What's the price?", "Where do I get liquidated?", "When did I get in?",
  "How big is it?", "What's my leverage?", "Do I have a stop loss?", "How much funding did I pay?", "How much is my account worth?",
  "What are my positions?", "What can I ask?", "Should I close it?", "Will it go up?", "How do I close it?", "Open another one",
  "Withdraw my money", "Close it when it hits 80", "What if I close it?", "What if I cut it in half?", "No", "Hang on", "Hello?", "Okay",
  "Thanks", "Say that again", "How's bitcoin?", "How's ether?", "Goodbye", "Something else entirely",
];
const PRICES = Array.from({ length: 71 }, (_, index) => 30 + index);
const MOVES = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50];
const WHAT_IFS = [
  ...PRICES.map((price) => `What if SOL goes to ${price}?`),
  ...MOVES.flatMap((move) => [`What if SOL drops ${move}%?`, `What if SOL goes up ${move}%?`]),
];
const TRADES = ["Cut it in half", "Close it", "Cut a quarter", "Cut 10 percent", "Hold", "Hold for 30 minutes", "Hold for 2 hours"];
const KEYS = ["0", "1", "2", "3", "4", "9"];

interface Scene {
  facts: AccountFacts;
  scope: Scope;
  actLinePct?: number;
  /** The account after a trade from here, or null if this scene can't show one. */
  after: (action: Action) => AccountFacts | null;
}

const spoken = new Set<string>();

function hear(text: string): void {
  for (const sentence of toSentences(text)) spoken.add(sentence);
}

/** Says everything that can follow from one moment of a call. */
function explore(scene: Scene, state: CallState): void {
  const { facts, scope, actLinePct } = scene;
  hear(menu(state, facts));
  for (const digits of KEYS) respond(scene, takeTurn({ facts, state, heard: null, digits, scope }));
  for (const heard of [...QUESTIONS, ...WHAT_IFS]) respond(scene, takeTurn({ facts, state, heard, digits: null, scope, actLinePct }));
  for (const heard of TRADES) {
    const asked = takeTurn({ facts, state, heard, digits: null, scope });
    respond(scene, asked);
    if (!asked.state.pending) continue;
    for (const answer of ["Yes", "No", "Maybe"]) respond(scene, takeTurn({ facts, state: asked.state, heard: answer, digits: null, scope }));
  }
}

function respond(scene: Scene, turn: ReturnType<typeof takeTurn>): void {
  hear(turn.say);
  if (!turn.action) return;
  const refusal = notRecorded(turn.action);
  if (refusal) return hear(refusal);
  const after = turn.action.kind === "hold" ? scene.facts : scene.after(turn.action);
  hear(after ? afterAction(scene.facts, after, turn.action, turn.state).say : ONE_TRADE);
}

function open(scene: Scene, mode: CallState["mode"]): CallState {
  const opening = openCall(scene.facts, mode, undefined, scene.scope);
  hear(opening.say);
  return opening.state;
}

const atRing = factsAt("none", CALL_AT.t, CALL_AT.mark);
const nothingMore = () => null;

function afterChoice(choice: Choice): AccountFacts {
  const cut = cutOf(choice);
  return cut ? factsAt(choice, cut.t, cut.mark, pointAfter(choice, cut)) : atRing;
}

/** The phone rings at night. */
function night(): void {
  const scene: Scene = { facts: atRing, scope: "danger", actLinePct: ACCOUNT.actLineBps / 100, after: (action) => afterChoice(action.kind === "cut" && action.bps === 10_000 ? "close" : "half") };
  const state = open(scene, "ring");
  explore(scene, state);
  explore(scene, { ...state, mode: "ask" });
  for (const choice of ["half", "close"] as const) {
    explore({ facts: afterChoice(choice), scope: "danger", after: nothingMore }, { ...state, mode: "ask" });
  }
}

/** You ring the practice line at noon. */
function noon(): void {
  const facts = factsAt("half", NIGHT_END);
  const cutTo = (bps: number) => {
    const result = askedCut(bps);
    return result ? factsAt("half", NIGHT_END, result.event.mark, result.after) : null;
  };
  const scene: Scene = { facts, scope: "anytime", after: (action) => (action.kind === "cut" ? cutTo(action.bps) : facts) };
  explore(scene, open(scene, "ask"));
  for (const bps of [5000, 10_000]) {
    const left = cutTo(bps);
    if (left) explore({ facts: left, scope: "anytime", after: nothingMore }, { mode: "ask", focus: "SOL", pending: null, turns: 2, misses: 0 });
  }
}

/** The practice account on the account page, which can only talk. */
function readOnly(): void {
  const scene: Scene = { facts: atRing, scope: "none", after: nothingMore };
  explore(scene, open(scene, "ask"));
}

night();
noon();
readOnly();
process.stdout.write(`${JSON.stringify([...spoken].sort(), null, 1)}\n`);
