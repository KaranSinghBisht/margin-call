/** The live voice on Vercel. On one computer, `scripts/serve.ts` accepts the same connection. */

import { upgradeWebSocket } from "@vercel/functions";
import { carry, refusal } from "@/server/live/connect";
import { get } from "@/server/route";

/** Twilio connects again if a call outlasts this. */
export const maxDuration = 300;

export const GET = get("phone/live", async (request, services) => {
  const refused = refusal(services, request.headers.get("x-twilio-signature"));
  if (refused) return new Response(refused.reason, { status: refused.status });
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("This address only takes WebSockets.", { status: 426 });
  return upgradeWebSocket((socket) => carry(socket, services));
});
