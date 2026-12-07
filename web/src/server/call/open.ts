/** Someone picked up: the first thing they hear. */

import { openAlert, openCall, PRACTICE } from "@/core";
import { getLine } from "../line/lines";
import { reportError } from "../log";
import { sayAndHangUp, sayThenGo } from "../phone/twiml";
import { voiceIn } from "../phone/voice";
import type { Services } from "../services";
import { noteCall } from "../watch/memory";
import { dangersIn } from "./look";
import { reportAnswered } from "./reports";
import { reply, see } from "./scene";
import { link } from "./tickets";
import { onThePhone, type Webhook } from "./webhook";
import { CANT_LOAD, CANT_LOAD_DANGER, DISCONNECTED, NO_ACCOUNT, ONE_MOMENT } from "./words";

const TRIES = 3;

export const pickedUp = (request: Request, services: Services) => onThePhone("voice", request, services, (webhook) => open(services, webhook));

async function open(services: Services, { ticket, desk, deadline }: Webhook<"voice">): Promise<string> {
  const { store, now } = services;
  const { callId, user } = ticket;
  const voice = voiceIn(ticket.language, desk.voice);
  await reportAnswered(store, callId, now());
  const [line, scene] = await Promise.all([
    getLine(store, user),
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
  const { facts, scopes, counts, live } = scene;
  if (ticket.because) {
    const canTrade = Object.values(scopes).some(({ scope }) => scope === "anytime");
    return reply(desk, now(), ticket, openAlert(facts, ticket.because, canTrade), counts);
  }
  const danger = ticket.symbol || !live ? undefined : dangersIn(live, line.settings.callLinePct)[0];
  // They asked for this call, but it turns out to be a warning too. The watcher should treat it as one.
  if (danger) await noteCall(store, user, { callId, placedAt: now(), symbol: danger.symbol, account: danger.account, chat: false });
  const symbol = ticket.symbol ?? danger?.symbol;
  const { scope, callLinePct } = (symbol && scopes[symbol]) || { scope: "none" as const };
  const opening = symbol ? openCall(facts, "ring", symbol, scope, callLinePct) : openCall(facts, "ask");
  if (!ticket.practice) return reply(desk, now(), ticket, opening, counts);
  return reply(desk, now(), ticket, { ...opening, say: `${PRACTICE} ${opening.say}`, state: { ...opening.state, practice: true } }, counts);
}
