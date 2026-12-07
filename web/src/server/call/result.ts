/** A cut or a hold was sent. Waits for the network, then says what the account looks like now. */

import { afterAction, type ActionProblem } from "@/core";
import type { ChainOutcome } from "../guard/outcome";
import { reportError } from "../log";
import { sayThenGo } from "../phone/twiml";
import { voiceIn } from "../phone/voice";
import type { Services } from "../services";
import { problemOf } from "./act";
import { reportOutcome } from "./reports";
import { LAST_HOP, reply, see, type Scene } from "./scene";
import { link, type ResultTicket } from "./tickets";
import { onThePhone, type Webhook } from "./webhook";
import { STILL_WAITING } from "./words";

/** Kept back for reading the account once the network has confirmed. */
const READING_MS = 1_200;
const PAUSE_MS = 300;

export const settled = (request: Request, services: Services) => onThePhone("result", request, services, (webhook) => tell(services, webhook));

async function tell(services: Services, { ticket, desk, deadline }: Webhook<"result">): Promise<string> {
  const { store, now } = services;
  const outcome = await confirmation(services, ticket.signature, deadline - READING_MS);
  if (!outcome && ticket.hop < LAST_HOP) {
    return sayThenGo(STILL_WAITING, voiceIn(ticket.language, desk.voice), link(desk, "result", { ...ticket, hop: ticket.hop + 1 }, now()));
  }
  const problem = outcome ? problemOf(outcome) : "unsure";
  if (ticket.action.kind === "cut" && (!problem || problem === "stale")) await reportOutcome(store, ticket.callId, { outcome: "acted" });
  const scene = await fresh(services, ticket, problem, deadline);
  const before = { positions: ticket.before ? [ticket.before] : [] };
  const shown = !problem && ticket.action.kind === "cut" && !(scene && changed(ticket, scene)) ? "lagging" : problem;
  return reply(desk, now(), ticket, afterAction(before, scene?.facts ?? null, ticket.action, ticket.state, shown), scene?.counts ?? {});
}

async function confirmation({ guard, now, sleep }: Services, signature: string, until: number): Promise<ChainOutcome | null> {
  for (;;) {
    const outcome = await guard?.outcome(signature).catch((error: unknown) => {
      reportError("checking a transaction", error);
      return null;
    });
    if (outcome) return outcome;
    if (now() + PAUSE_MS >= until) return null;
    await sleep(PAUSE_MS);
  }
}

/** Phoenix's API trails the chain a little. After a cut, read until the position has changed or time is up. */
async function fresh(services: Services, ticket: ResultTicket, problem: ActionProblem | undefined, deadline: number): Promise<Scene | null> {
  const { now, sleep } = services;
  let latest: Scene | null = null;
  for (;;) {
    const scene = await see(services, ticket, deadline).catch((error: unknown) => {
      reportError("loading an account after a trade", error);
      return null;
    });
    latest = scene ?? latest;
    const enough = latest && (problem || ticket.action.kind === "hold" || changed(ticket, latest));
    if (enough || now() + PAUSE_MS >= deadline) return latest;
    await sleep(PAUSE_MS);
  }
}

function changed({ before }: ResultTicket, { facts }: Scene): boolean {
  const position = facts.positions.find(({ symbol }) => symbol === before?.symbol);
  return !before || !position || position.size < before.size;
}
