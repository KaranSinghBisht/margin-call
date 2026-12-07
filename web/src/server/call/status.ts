/** Twilio reports how a call ended, and how long it was. That's how the watcher learns about no-answer and busy. */

import { hangUp } from "../phone/twiml";
import type { Services } from "../services";
import { countEnded, spend } from "./credits";
import { reportEnded } from "./reports";
import { onThePhone } from "./webhook";

const OVER = new Set(["completed", "busy", "no-answer", "failed", "canceled"]);

export const callStatus = (request: Request, services: Services) =>
  onThePhone("status", request, services, async ({ ticket, fields }) => {
    const { store, now } = services;
    // Twilio can send the same report twice, and only the first one counts.
    if (OVER.has(fields.get("CallStatus") ?? "") && (await reportEnded(store, ticket.callId, now()))) {
      const seconds = Number(fields.get("CallDuration")) || 0;
      // A warning about real money doesn't use up the free minutes.
      const counts = seconds > 0 && ticket.pool !== "real" ? ticket.phoneIndex : null;
      await Promise.all([countEnded(services, ticket.pool, seconds), counts && spend(store, counts, seconds)]);
    }
    return hangUp();
  });
