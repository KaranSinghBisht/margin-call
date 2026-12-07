/** Carries out what the person decided. The guard on-chain has the last word on every cut. */

import { afterAction, type Action, type ActionProblem, type TurnOutput } from "@/core";
import { MAX_HOLD_SLOTS } from "@/core/guard";
import type { SendResult } from "../guard/chain";
import type { ChainOutcome } from "../guard/outcome";
import { addAlert } from "../alerts";
import { reportError } from "../log";
import { actOnPlay } from "../play/play";
import { sayThenGo } from "../phone/twiml";
import { voiceIn } from "../phone/voice";
import type { Services } from "../services";
import { accountOf, guardOf, type Guarded, type Look } from "./look";
import { practiceFacts, practiceStep } from "./practice";
import { reportOutcome } from "./reports";
import { reply, type Scene } from "./scene";
import { link, type TurnTicket } from "./tickets";
import type { Webhook } from "./webhook";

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

export async function act(services: Services, webhook: Webhook<"turn">, scene: Scene, decided: Decided): Promise<string> {
  const { ticket, desk } = webhook;
  const { action, state } = decided;
  if (!scene.live) return practise(services, webhook, decided);
  if (action.kind === "alert") return rememberAlert(services, webhook, scene, { ...decided, action });
  if (scene.live.play) return play(services, webhook, scene, { ...decided, action });
  const started = await start(services, webhook, scene.live, decided);
  if ("signature" in started) {
    const before = action.kind === "cut" ? (scene.facts.positions.find((position) => position.symbol === action.symbol) ?? null) : null;
    const { callId, user, account, since, language, practice, hop } = ticket;
    const waiting = { callId, user, account, since, language, practice, hop: hop + 1, state, action, ...started, before };
    return sayThenGo(decided.say, voiceIn(language, desk.voice), link(desk, "result", waiting, services.now()));
  }
  const settled = afterAction(scene.facts, scene.facts, action, state, started.problem);
  const say = started.problem ? settled.say : `${decided.say} ${settled.say}`;
  return reply(desk, services.now(), ticket, { ...settled, say }, scene.counts);
}

async function start(services: Services, { ticket, deadline }: Webhook<"turn">, live: Look, { action, state }: Decided): Promise<Started> {
  const { store, now } = services;
  const symbol = action.kind === "cut" ? action.symbol : state.focus;
  const guarded = guardOf(live, symbol);
  const account = accountOf(live, symbol);
  if (action.kind === "hold") {
    // The watcher keeps quiet whatever happens to the transaction, because the voice is about to promise it.
    await reportOutcome(store, ticket.callId, account, { holdMinutes: action.minutes });
    if (!guarded) return { problem: undefined };
  }
  const expected = guarded && ticket.counts[guarded.status.subaccount];
  if (!guarded || !expected || deadline - now() < LEAST_MS) return { problem: "failed" };
  // Written before sending, so that a crash in between leaves the watcher looking again instead of going quiet.
  if (action.kind === "cut") await reportOutcome(store, ticket.callId, account, { cut: "unsure" });
  try {
    const result = await send(services, live, guarded, action, BigInt(expected), () => deadline - now());
    if (result.sent) return { signature: result.signature, subaccount: guarded.status.subaccount };
    const problem = problemOf(result.outcome);
    if (action.kind === "cut" && problem && CERTAIN.has(problem)) await reportOutcome(store, ticket.callId, account, { cut: null });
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

async function rememberAlert({ store, now }: Services, { ticket, desk }: Webhook<"turn">, scene: Scene, { action, state }: Decided & { action: Extract<Action, { kind: "alert" }> }): Promise<string> {
  const saved = await addAlert(store, ticket.user, ticket.account, action.rule);
  return reply(desk, now(), ticket, afterAction(scene.facts, scene.facts, action, state, saved ? undefined : "failed"), scene.counts);
}

/** Play money trades at once, so the result comes in the same breath. */
async function play(services: Services, { ticket, desk, deadline }: Webhook<"turn">, scene: Scene, { action, state, say }: Decided & { action: Exclude<Action, { kind: "alert" }> }): Promise<string> {
  const { store, now } = services;
  const { facts, problem } = await actOnPlay(services, ticket.user, action, "call", Math.max(100, deadline - now()));
  if (!problem) await reportOutcome(store, ticket.callId, 0, action.kind === "hold" ? { holdMinutes: action.minutes } : { cut: "done" });
  const settled = afterAction(scene.facts, facts, action, state, problem);
  return reply(desk, now(), ticket, { ...settled, say: problem ? settled.say : `${say} ${settled.say}` }, {});
}

/** The same words as a real trade, with recorded numbers. */
function practise({ now }: Services, { ticket, desk }: Webhook<"turn">, { action, state, say }: Decided): string {
  const stage: NonNullable<TurnTicket["practice"]> = ticket.practice ?? "ringing";
  const next = practiceStep(stage, action);
  if ("refusal" in next) return reply(desk, now(), ticket, { say: next.refusal, state: { ...state, mode: "ask" }, action: null, needsModel: false, end: false }, {});
  const settled = afterAction(practiceFacts(stage), practiceFacts(next.stage), action, state);
  return reply(desk, now(), { ...ticket, practice: next.stage }, { ...settled, say: `${say} ${settled.say}` }, {});
}
