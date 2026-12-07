/** Twilio reports how a call ended. That's how the watcher learns about no-answer and busy. */

import { hangUp } from "../phone/twiml";
import type { Services } from "../services";
import { reportEnded } from "./reports";
import { onThePhone } from "./webhook";

const OVER = new Set(["completed", "busy", "no-answer", "failed", "canceled"]);

export const callStatus = (request: Request, services: Services) =>
  onThePhone("status", request, services, async ({ ticket, fields }) => {
    if (OVER.has(fields.get("CallStatus") ?? "")) await reportEnded(services.store, ticket.callId, services.now());
    return hangUp();
  });
