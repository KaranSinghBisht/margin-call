/** Someone picked up: the first thing they hear. */

import { openCall } from "@/core";
import { getLine } from "../line/lines";
import { reportError } from "../log";
import { sayAndHangUp, sayThenGo } from "../phone/twiml";
import { voiceIn } from "../phone/voice";
import type { Services } from "../services";
import { noteCall } from "../watch/memory";
import { nearestDanger } from "./look";
import { reportAnswered } from "./reports";
import { reply, see } from "./scene";
import { link } from "./tickets";
import { onThePhone, type Webhook } from "./webhook";
import { CANT_LOAD, CANT_LOAD_DANGER, DISCONNECTED, NO_ACCOUNT, ONE_MOMENT, PRACTICE } from "./words";

const TRIES = 3;

export const pickedUp = (request: Request, services: Services) => onThePhone("voice", request, services, (webhook) => open(services, webhook));

async function open(services: Services, { ticket, desk, deadline }: Webhook<"voice">): Promise<string> {
  const { store, now } = services;
  const { callId, wallet } = ticket;
  const voice = voiceIn(ticket.language, desk.voice);
  await reportAnswered(store, callId, now());
  const [line, scene] = await Promise.all([
    getLine(store, wallet),
    see(services, ticket, deadline).catch((error: unknown) => {
      reportError("loading an account for a call", error);
      return "unreachable" as const;
    }),
  ]);
  if (line?.since !== ticket.since) return sayAndHangUp(DISCONNECTED, voice);
  if (scene === "unreachable") {
    if (ticket.hop < TRIES) return sayThenGo(ONE_MOMENT, voice, link(desk, "voice", { ...ticket, hop: ticket.hop + 1 }, now()));
    return sayAndHangUp(ticket.symbol ? CANT_LOAD_DANGER : CANT_LOAD, voice);
  }
  if (!scene) return sayAndHangUp(NO_ACCOUNT, voice);
  const { facts, scopes, counts } = scene;
  const symbol = ticket.symbol ?? nearestDanger(facts, scopes, line.settings.callLinePct)?.symbol;
  // They asked for this call, but it turns out to be a warning too. The watcher should treat it as one.
  if (symbol && !ticket.symbol) await noteCall(store, wallet, { callId, placedAt: now(), symbol, chat: false });
  const opening = symbol ? openCall(facts, "ring", symbol, scopes[symbol]?.scope ?? "none") : openCall(facts, "ask");
  return reply(desk, now(), ticket, ticket.practice ? { ...opening, say: `${PRACTICE} ${opening.say}` } : opening, counts);
}
