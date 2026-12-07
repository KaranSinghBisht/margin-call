/** The person pressed a key, said something, or said nothing, and Twilio tells us by webhook. */

import { sayAndHangUp } from "../phone/twiml";
import { voiceIn } from "../phone/voice";
import type { Services } from "../services";
import { decide } from "./decide";
import { see } from "./scene";
import { twimlOf } from "./step";
import { link, newId } from "./tickets";
import { onThePhone, type Webhook } from "./webhook";
import { WENT_WRONG } from "./words";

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

async function respond(services: Services, { ticket, fields, desk, deadline }: Webhook<"turn">): Promise<string> {
  const input = { heard: fields.get("SpeechResult") || null, digits: fields.get("Digits") || null };
  const step = await decide(services, ticket, input, { deadline, load: () => see(services, ticket, deadline) });
  // A step of a turn never asks for the same turn again, since each prompt can be answered once.
  return twimlOf(desk, services.now(), ticket, step, () => link(desk, "turn", { ...ticket, nonce: newId() }, services.now()));
}
