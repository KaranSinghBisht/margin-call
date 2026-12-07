/** The person pressed a key, said something, or said nothing. */

import { menu, takeTurn, tookPart, type AccountFacts, type TurnOutput } from "@/core";
import { getLine } from "../line/lines";
import { reportError } from "../log";
import { sayAndHangUp } from "../phone/twiml";
import { voiceIn } from "../phone/voice";
import type { Services } from "../services";
import { act } from "./act";
import { accountOf } from "./look";
import { reportEngaged, reportOutcome, reportTalking } from "./reports";
import { outOfHops, reply, see } from "./scene";
import { onThePhone, type Webhook } from "./webhook";
import { DISCONNECTED, NO_ACCOUNT, TRY_AGAIN, WENT_WRONG } from "./words";

const MAX_HEARD = 300;
/** Less than this isn't enough for a model to answer. */
const LEAST_THINKING_MS = 900;
const KEEP_SECONDS = 15 * 60;

export const answered = (request: Request, services: Services) =>
  onThePhone("turn", request, services, (webhook) => once(services, webhook, () => respond(services, webhook)));

/** Runs the work for a prompt once. If Twilio sends the same answer again, it gets the same reply again, word for word. */
async function once({ store, now, sleep }: Services, { ticket, desk, deadline }: Webhook<"turn">, work: () => Promise<string>): Promise<string> {
  const key = `prompt:${ticket.nonce}`;
  if (await store.set(`${key}:taken`, 1, { onlyIfNew: true, ttlSeconds: KEEP_SECONDS })) {
    const twiml = await work();
    await store.set(`${key}:reply`, twiml, { ttlSeconds: KEEP_SECONDS });
    return twiml;
  }
  while (now() < deadline) {
    const twiml = await store.get<string>(`${key}:reply`);
    if (twiml) return twiml;
    await sleep(200);
  }
  return sayAndHangUp(WENT_WRONG, voiceIn(ticket.language, desk.voice));
}

async function respond(services: Services, webhook: Webhook<"turn">): Promise<string> {
  const { store, now } = services;
  const { ticket, fields, desk, deadline } = webhook;
  const { state } = ticket;
  const heard = fields.get("SpeechResult")?.slice(0, MAX_HEARD) || null;
  const digits = fields.get("Digits") || null;
  const voice = voiceIn(ticket.language, desk.voice);
  const [line, scene] = await Promise.all([
    getLine(store, ticket.wallet),
    see(services, ticket, deadline).catch((error: unknown) => {
      reportError("loading an account during a call", error);
      return "unreachable" as const;
    }),
    heard || digits ? reportTalking(store, ticket.callId) : null,
    tookPart({ heard, digits }) ? reportEngaged(store, ticket.callId) : null,
  ]);
  if (line?.since !== ticket.since) return sayAndHangUp(DISCONNECTED, voice);
  if (scene === "unreachable") return reply(desk, now(), ticket, { say: TRY_AGAIN, state, action: null, needsModel: false, end: false }, ticket.counts);
  if (!scene) return sayAndHangUp(NO_ACCOUNT, voice);
  const focus = (state.focus && scene.scopes[state.focus]) || { scope: "none" as const };
  const turn = takeTurn({ facts: scene.facts, state, heard, digits, ...focus, scopes: scene.scopes });
  if (turn.action) {
    // A key or a clear yes. Not every yes sounds like a person by itself.
    await reportEngaged(store, ticket.callId);
    return act(services, webhook, scene, { ...turn, action: turn.action });
  }
  // They wanted something, but the call is over before they can confirm it. The watcher should look again at once.
  const { pending } = turn.state;
  if (pending && scene.live && outOfHops(ticket)) {
    await reportOutcome(store, ticket.callId, accountOf(scene.live, pending.kind === "cut" ? pending.symbol : state.focus), { cut: "unsure" });
  }
  const spoken = turn.needsModel && heard ? await think(services, heard, scene.facts, turn, deadline) : turn;
  return reply(desk, now(), ticket, spoken, scene.counts);
}

/** Asks the model if there's time, and falls back to the plain answer. */
async function think({ model, now }: Services, heard: string, facts: AccountFacts, fallback: TurnOutput, deadline: number): Promise<TurnOutput> {
  const left = deadline - now();
  const answer = model && left >= LEAST_THINKING_MS ? await model.answer(heard, facts, left) : null;
  return answer ? { ...fallback, say: `${answer}${menu(fallback.state, facts)}` } : fallback;
}
