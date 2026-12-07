/** Someone picked up: the first thing they hear. */

import { openAlert, openCall, PRACTICE } from "@/core";
import { getLine } from "../line/lines";
import { reportError } from "../log";
import type { Services } from "../services";
import { noteCall } from "../watch/memory";
import { dangersIn } from "./look";
import { reportAnswered } from "./reports";
import { goLive } from "../live/handover";
import { see } from "./scene";
import { twimlOf, type Step } from "./step";
import { link, type OpeningTicket } from "./tickets";
import { onThePhone } from "./webhook";
import { CANT_LOAD, CANT_LOAD_DANGER, DISCONNECTED, NO_ACCOUNT, ONE_MOMENT } from "./words";

const TRIES = 3;

export const pickedUp = (request: Request, services: Services) =>
  onThePhone("voice", request, services, async ({ ticket, desk, deadline }) => {
    const step = await open(services, ticket, deadline);
    const live = step.kind === "talk" && (await goLive(services, desk, ticket, step));
    return live || twimlOf(desk, services.now(), ticket, step, () => link(desk, "voice", { ...ticket, hop: ticket.hop + 1 }, services.now()));
  });

async function open(services: Services, ticket: OpeningTicket, deadline: number): Promise<Step> {
  const { store, now } = services;
  const { callId, user, practice } = ticket;
  await reportAnswered(store, callId, now());
  const [line, scene] = await Promise.all([
    getLine(store, user),
    see(services, ticket, deadline).catch((error: unknown) => {
      reportError("loading an account for a call", error);
      return "unreachable" as const;
    }),
  ]);
  if (line?.since !== ticket.since) return { kind: "bye", say: DISCONNECTED };
  if (scene === "unreachable") {
    if (ticket.hop < TRIES) return { kind: "again", say: ONE_MOMENT };
    return { kind: "bye", say: ticket.symbol ? CANT_LOAD_DANGER : CANT_LOAD };
  }
  if (!scene) return { kind: "bye", say: NO_ACCOUNT };
  const { facts, scopes, counts, live } = scene;
  // Whatever it rang about, a position in danger comes first.
  const danger = ticket.symbol || !live ? undefined : dangersIn(live, line.settings.callLinePct)[0];
  if (ticket.because && !danger) {
    const canTrade = Object.values(scopes).some(({ scope }) => scope === "anytime");
    return { kind: "talk", output: openAlert(facts, ticket.because, canTrade), counts, practice };
  }
  // They asked for this call, but it turns out to be a warning too. The watcher should treat it as one.
  if (danger) await noteCall(store, user, { callId, placedAt: now(), symbol: danger.symbol, account: danger.account, chat: false });
  const symbol = ticket.symbol ?? danger?.symbol;
  const { scope, callLinePct } = (symbol && scopes[symbol]) || { scope: "none" as const };
  const opening = symbol ? openCall(facts, "ring", symbol, scope, callLinePct) : openCall(facts, "ask");
  if (practice) return { kind: "talk", output: { ...opening, say: `${PRACTICE} ${opening.say}`, state: { ...opening.state, practice: true } }, counts, practice };
  // One warning at a time. The watcher rings about the others.
  const known = live ? dangersIn(live, line.settings.callLinePct).map((one) => one.symbol) : [];
  return { kind: "talk", output: { ...opening, state: { ...opening.state, known: symbol ? [...known, symbol] : known } }, counts, practice };
}
