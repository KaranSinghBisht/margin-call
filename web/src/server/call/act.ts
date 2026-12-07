/** Carries out what the person decided. The guard on-chain has the last word on every cut. */

import { afterAction, type Action, type ActionProblem, type TurnOutput } from "@/core";
import { MAX_HOLD_SLOTS } from "@/core/guard";
import type { SendResult } from "../guard/chain";
import type { ChainOutcome } from "../guard/outcome";
import { addAlert } from "../alerts";
import { buyCover } from "../bets/play";
import { reportError } from "../log";
import { actOnPlay } from "../play/play";
import type { Services } from "../services";
import { setUpdates } from "../watch/updates";
import { accountOf, guardOf, type Guarded, type Look } from "./look";
import { practiceFacts, practiceStep } from "./practice";
import { reportOutcome } from "./reports";
import type { Scene } from "./scene";
import type { Step } from "./step";
import type { OpenCall } from "./tickets";

type Decided = TurnOutput & { action: Action };
/** Either on its way to the network, or settled already: with a problem, or because nothing had to be sent. */
type Started = { signature: string; subaccount: number } | { problem: ActionProblem | undefined };

/** The cut certainly didn't happen, so there is nothing to look at again. After a "stale", the guard may have done something else. */
export const CERTAIN = new Set<ActionProblem>(["failed", "moved", "closed", "changed"]);

const SLOTS_PER_MINUTE = 150;
/** Don't start a transaction that couldn't be reported in time. */
const LEAST_MS = 700;

export function problemOf({ kind }: ChainOutcome): ActionProblem | undefined {
  if (kind === "done") return undefined;
  // Only the backstop has to wait. If it ever happens here, the guard did something else first.
  return kind === "waiting" ? "stale" : kind;
}

export async function act(services: Services, call: OpenCall, scene: Scene, decided: Decided, deadline: number): Promise<Step> {
  const { action, state } = decided;
  if (!scene.live) return practise(call, decided);
  if (action.kind === "alert") return rememberAlert(services, call, scene, { ...decided, action });
  if (action.kind === "updates") return changeUpdates(services, call, scene, { ...decided, action });
  if (action.kind === "cover") return cover(services, call, scene, { ...decided, action });
  if (scene.live.play) return play(services, call, scene, { ...decided, action }, deadline);
  const started = await start(services, call, scene.live, decided, deadline);
  if ("signature" in started) {
    const before = action.kind === "cut" ? (scene.facts.positions.find((position) => position.symbol === action.symbol) ?? null) : null;
    return { kind: "wait", say: decided.say, waiting: { state, action, ...started, before } };
  }
  const settled = afterAction(scene.facts, scene.facts, action, state, started.problem);
  const say = started.problem ? settled.say : `${decided.say} ${settled.say}`;
  return { kind: "talk", output: { ...settled, say }, counts: scene.counts, practice: call.practice };
}

async function start(services: Services, call: OpenCall, live: Look, { action, state }: Decided, deadline: number): Promise<Started> {
  const { store, now } = services;
  const symbol = action.kind === "cut" ? action.symbol : state.focus;
  const guarded = guardOf(live, symbol);
  const account = accountOf(live, symbol);
  if (action.kind === "hold") {
    // The watcher keeps quiet whatever happens to the transaction, because the voice is about to promise it.
    await reportOutcome(store, call.callId, account, { holdMinutes: action.minutes });
    if (!guarded) return { problem: undefined };
  }
  const expected = guarded && call.counts[guarded.status.subaccount];
  if (!guarded || !expected || deadline - now() < LEAST_MS) return { problem: "failed" };
  // Written before sending, so that a crash in between leaves the watcher looking again instead of going quiet.
  if (action.kind === "cut") await reportOutcome(store, call.callId, account, { cut: "unsure" });
  try {
    const result = await send(services, live, guarded, action, BigInt(expected), () => deadline - now());
    if (result.sent) return { signature: result.signature, subaccount: guarded.status.subaccount };
    const problem = problemOf(result.outcome);
    if (action.kind === "cut" && problem && CERTAIN.has(problem)) await reportOutcome(store, call.callId, account, { cut: null });
    return { problem };
  } catch (error) {
    reportError(`sending a ${action.kind}`, error);
    return { problem: "failed" };
  }
}

/** The size that was agreed, in Phoenix's units. The position as it is now tells how large one unit is. */
function agreedLots({ facts, holdings }: Look, { symbol, agreed }: Extract<Action, { kind: "cut" }>): bigint {
  const index = facts.positions.findIndex((position) => position.symbol === symbol);
  const { lots } = holdings[index];
  return BigInt(agreed === undefined ? lots : Math.round((agreed * Math.abs(lots)) / facts.positions[index].size));
}

async function send({ guard, phoenix }: Services, live: Look, { status, market }: Guarded, action: Action, expected: bigint, left: () => number): Promise<SendResult> {
  if (!guard) return { sent: false, outcome: { kind: "failed" } };
  if (action.kind === "hold") return guard.hold(status, Math.min(MAX_HOLD_SLOTS, Math.round(action.minutes * SLOTS_PER_MINUTE)), expected, left());
  if (action.kind !== "cut") return { sent: false, outcome: { kind: "failed" } };
  const accounts = await phoenix.marketAccounts(market);
  return guard.cut(status, accounts, { bps: action.bps, agreedLots: agreedLots(live, action) }, expected, left());
}

async function rememberAlert({ store }: Services, call: OpenCall, scene: Scene, { action, state }: Decided & { action: Extract<Action, { kind: "alert" }> }): Promise<Step> {
  const saved = await addAlert(store, call.user, call.account, action.rule);
  return { kind: "talk", output: afterAction(scene.facts, scene.facts, action, state, saved ? undefined : "failed"), counts: scene.counts, practice: call.practice };
}

async function changeUpdates(services: Services, call: OpenCall, scene: Scene, { action, state, say }: Decided & { action: Extract<Action, { kind: "updates" }> }): Promise<Step> {
  const problem = (await setUpdates(services, call.user, call.since, action.everyHours)) ? undefined : "failed";
  const settled = afterAction(scene.facts, scene.facts, action, state, problem);
  return { kind: "talk", output: { ...settled, say: problem ? settled.say : `${say} ${settled.say}` }, counts: scene.counts, practice: call.practice };
}

/** Cover is play money only, and bought at once. */
async function cover(services: Services, call: OpenCall, scene: Scene, { action, state, say }: Decided & { action: Extract<Action, { kind: "cover" }> }): Promise<Step> {
  const problem = scene.live?.play ? await buyCover(services, call.user, action.cover, action.usd, "call") : "failed";
  const settled = afterAction(scene.facts, scene.facts, action, state, problem);
  return { kind: "talk", output: { ...settled, say: problem ? settled.say : `${say} ${settled.say}` }, counts: scene.counts, practice: call.practice };
}

type OnPlay = Decided & { action: Exclude<Action, { kind: "alert" | "cover" | "updates" }> };

/** Play money trades at once, so the result comes in the same breath. */
async function play(services: Services, call: OpenCall, scene: Scene, { action, state, say }: OnPlay, deadline: number): Promise<Step> {
  const { store, now } = services;
  const { facts, problem } = await actOnPlay(services, call.user, action, "call", Math.max(100, deadline - now()));
  // Buying more settles nothing about the danger.
  if (!problem && action.kind !== "add") await reportOutcome(store, call.callId, 0, action.kind === "hold" ? { holdMinutes: action.minutes } : { cut: "done" });
  // Cover was found for the account as it was. A hold doesn't change what would cover it.
  const settled = afterAction(scene.facts, { ...facts, cover: scene.facts.cover }, action, state, problem);
  return { kind: "talk", output: { ...settled, say: problem ? settled.say : `${say} ${settled.say}` }, counts: {}, practice: call.practice };
}

/** The same words as a real trade, with recorded numbers. */
function practise(call: OpenCall, { action, state, say }: Decided): Step {
  const stage = call.practice ?? "ringing";
  const next = practiceStep(stage, action);
  if ("refusal" in next) return { kind: "talk", output: { say: next.refusal, state: { ...state, mode: "ask" }, action: null, needsModel: false, end: false }, counts: {}, practice: stage };
  const settled = afterAction(practiceFacts(stage), practiceFacts(next.stage), action, state);
  return { kind: "talk", output: { ...settled, say: `${say} ${settled.say}` }, counts: {}, practice: next.stage };
}
