/** What to do about a key, a sentence or a silence. The same for every line. */

import { answersAlert, breakIn, menu, takeReworded, takeTurn, tookPart, type TurnInput, type TurnOutput } from "@/core";
import { getLine } from "../line/lines";
import { reportError } from "../log";
import type { Services } from "../services";
import { act } from "./act";
import { accountOf, dangersIn } from "./look";
import { reportEngaged, reportOutcome, reportTalking } from "./reports";
import type { Scene } from "./scene";
import { outOfHops, type Step } from "./step";
import type { OpenCall } from "./tickets";
import { DISCONNECTED, NO_ACCOUNT, TRY_AGAIN } from "./words";

const MAX_HEARD = 300;
/** Less than this isn't enough for a model to answer. */
const LEAST_THINKING_MS = 900;

export type Said = Pick<TurnInput, "heard" | "digits">;

export interface Means {
  /** Have the answer by this moment. */
  deadline: number;
  /** The account now. Null when there is none. */
  load: () => Promise<Scene | null>;
  /** What we said last, if this line knows it. */
  previous?: string;
  /** Called when the answer needs a model, which takes a moment. */
  thinking?: () => void;
}

export async function decide(services: Services, call: OpenCall, said: Said, means: Means): Promise<Step> {
  const { store } = services;
  const { state, callId, practice } = call;
  const heard = said.heard?.slice(0, MAX_HEARD) ?? null;
  const { digits } = said;
  const [line, scene] = await Promise.all([
    getLine(store, call.user),
    means.load().catch((error: unknown) => {
      reportError("loading an account during a call", error);
      return "unreachable" as const;
    }),
    heard || digits ? reportTalking(store, callId) : null,
    tookPart({ heard, digits }) || answersAlert(state, heard) ? reportEngaged(store, callId) : null,
  ]);
  if (line?.since !== call.since) return { kind: "bye", say: DISCONNECTED };
  if (scene === "unreachable") return { kind: "talk", output: { say: TRY_AGAIN, state, action: null, needsModel: false, end: false }, counts: call.counts, practice };
  if (!scene) return { kind: "bye", say: NO_ACCOUNT };
  const focus = (state.focus && scene.scopes[state.focus]) || { scope: "none" as const };
  const input = { facts: scene.facts, state, heard, digits, ...focus, scopes: scene.scopes, previous: means.previous };
  const turn = await think(services, input, takeTurn(input), means);
  if (turn.action) {
    // A key or a clear yes. Not every yes sounds like a person by itself.
    await reportEngaged(store, callId);
    return act(services, call, scene, { ...turn, action: turn.action }, means.deadline);
  }
  const danger = scene.live && turn.state.mode === "ask" && !turn.end && !turn.state.pending && dangersIn(scene.live, line.settings.callLinePct).find(({ symbol }) => !state.known?.includes(symbol));
  // The watcher isn't told. If they hang up on this without deciding anything, it rings.
  if (danger) return { kind: "talk", output: breakIn(scene.facts, turn.state, danger.symbol, scene.scopes[danger.symbol] ?? { scope: "none" }, state.pending !== null), counts: scene.counts, practice };
  // They wanted something, but the call is over before they can confirm it. The watcher should look again at once.
  const { pending } = turn.state;
  if (pending && scene.live && outOfHops(call)) {
    await reportOutcome(store, callId, accountOf(scene.live, pending.kind === "cut" ? pending.symbol : state.focus), { cut: "unsure" });
  }
  return { kind: "talk", output: turn, counts: scene.counts, practice };
}

/** Asks the model if the rules are lost and there's time. Otherwise the plain answer stands. */
async function think({ model, now }: Services, input: TurnInput, plain: TurnOutput, { deadline, thinking }: Means): Promise<TurnOutput> {
  const left = deadline - now();
  if (!plain.needsModel || !input.heard || !model || left < LEAST_THINKING_MS) return plain;
  thinking?.();
  const thought = await model.answer(input.heard, input.facts, left, input.previous);
  if (!thought) return plain;
  if ("means" in thought) return takeReworded(input, thought.means) ?? plain;
  return { ...plain, say: `${thought.say}${menu(plain.state, input.facts)}` };
}
