/** A cut or a hold was sent. Waits for the network, then says what the account looks like now. */

import { afterAction, type ActionProblem } from "@/core";
import { confirmation } from "../guard/confirmation";
import { reportError } from "../log";
import type { Services } from "../services";
import { CERTAIN, problemOf } from "./act";
import { reportOutcome } from "./reports";
import { see, type Scene } from "./scene";
import { LAST_HOP, twimlOf, type Step } from "./step";
import { link, type ResultTicket } from "./tickets";
import { onThePhone } from "./webhook";
import { STILL_WAITING } from "./words";

/** Kept back for reading the account once the network has confirmed. */
const READING_MS = 1_200;
const PAUSE_MS = 300;

export const settled = (request: Request, services: Services) =>
  onThePhone("result", request, services, async ({ ticket, desk, deadline }) => {
    const step = await resultOf(services, ticket, deadline);
    return twimlOf(desk, services.now(), ticket, step, () => link(desk, "result", { ...ticket, hop: ticket.hop + 1 }, services.now()));
  });

/** "Again" while the network hasn't decided, up to the last hop. */
export async function resultOf(services: Services, ticket: ResultTicket, deadline: number): Promise<Step> {
  const { store } = services;
  const outcome = await confirmation(services, ticket.signature, deadline - READING_MS);
  if (!outcome && ticket.hop < LAST_HOP) return { kind: "again", say: STILL_WAITING };
  const problem = outcome ? problemOf(outcome) : "unsure";
  // Anything else stays "unsure", so the watcher looks again.
  if (ticket.action.kind === "cut" && (!problem || CERTAIN.has(problem))) {
    await reportOutcome(store, ticket.callId, ticket.subaccount, { cut: problem ? null : "done" });
  }
  const scene = await fresh(services, ticket, problem, deadline);
  const before = { positions: ticket.before ? [ticket.before] : [] };
  const shown = !problem && ticket.action.kind === "cut" && !(scene && changed(ticket, scene)) ? "lagging" : problem;
  return { kind: "talk", output: afterAction(before, scene?.facts ?? null, ticket.action, ticket.state, shown), counts: scene?.counts ?? {}, practice: ticket.practice };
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
