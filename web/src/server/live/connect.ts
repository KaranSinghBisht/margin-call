/** The socket between Twilio and a live call. */

import type { WebSocket } from "ws";
import { KnownError, reportError } from "../log";
import { isFromTwilio } from "../phone/signature";
import type { Services } from "../services";
import { readMessage } from "./messages";
import { LiveCall } from "./session";

const NOTHING = new URLSearchParams();

/**
 * Why a connection can't be accepted, or null. Twilio signs the handshake like a webhook, but its docs don't say whether as wss://
 * or as https://, so either will do: both take our auth token. The call itself is found by an id that only its TwiML had.
 */
export function refusal({ desk }: Pick<Services, "desk">, signature: string | null): { status: number; reason: string } | null {
  if (!desk?.liveVoice) return { status: 503, reason: "The live voice isn't set up." };
  const path = `${desk.baseUrl}/api/phone/live`;
  const forms = [path.replace(/^http/, "ws"), path].flatMap((url) => [url, `${url}/`]);
  if (forms.some((url) => isFromTwilio(desk.twilio.authToken, signature, url, NOTHING))) return null;
  reportError("the live voice", new KnownError(signature ? "the signature of the connection doesn't match" : "the connection wasn't signed"));
  return { status: 403, reason: "This connection isn't signed by Twilio." };
}

export function carry(socket: WebSocket, services: Services): void {
  const call = new LiveCall(services, {
    send: (message) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
    },
    close: () => socket.close(1008),
  });
  socket.on("message", (data) => {
    const message = readMessage(String(data));
    if (message) call.receive(message).catch((error: unknown) => reportError("a live call", error));
  });
  socket.on("error", (error) => reportError("the live connection", error));
  socket.on("close", () => call.stop());
}
