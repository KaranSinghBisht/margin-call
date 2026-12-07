/**
 * Runs everything in one process on one computer: the built site, the live voice and the watcher.
 *
 *   pnpm build && pnpm serve          http://localhost:3000, or set PORT
 *
 * `next start` can't take the live voice's WebSocket, and a separate process couldn't see accounts that are kept in memory.
 */

import { createServer, type IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import next from "next";
import { WebSocketServer } from "ws";
import { carry, refusal } from "@/server/live/connect";
import { reportError } from "@/server/log";
import type { Services } from "@/server/services";
import { watchPass } from "@/server/watch/pass";

const WATCH_EVERY_MS = 15_000;
const LARGEST_MESSAGE = 64 * 1024;

const print = (text: string) => process.stdout.write(`${new Date().toLocaleTimeString()}  ${text}\n`);

function refuse(socket: Duplex, status: number, reason: string): void {
  socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: ${Buffer.byteLength(reason)}\r\n\r\n${reason}`);
}

function takeSockets(services: Services) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: LARGEST_MESSAGE });
  return (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on("error", () => socket.destroy());
    if (request.url?.split("?")[0] !== "/api/phone/live") return refuse(socket, 404, "Nothing here takes WebSockets.");
    const signature = request.headers["x-twilio-signature"];
    const refused = refusal(services, typeof signature === "string" ? signature : null);
    if (refused) return refuse(socket, refused.status, refused.reason);
    sockets.handleUpgrade(request, socket, head, (connected) => carry(connected, services));
  };
}

async function watch(services: Services): Promise<never> {
  for (;;) {
    const started = Date.now();
    await watchPass(services).then(
      ({ lines, rang, backstops, failed }) => (rang || backstops || failed) && print(`${lines} lines, ${rang} rang, ${backstops} backstops, ${failed} failed`),
      (error: unknown) => reportError("the watcher", error),
    );
    await sleep(Math.max(1_000, WATCH_EVERY_MS - (Date.now() - started)));
  }
}

async function serve(): Promise<void> {
  const port = Number(process.env.PORT ?? 3000);
  const hostname = process.env.HOST ?? "127.0.0.1";
  // Next listens for WebSockets too, from the first request on, and closes any to a path it knows. This gives it a server that never gets one.
  const app = next({ dev: false, hostname, port, httpServer: createServer() });
  await app.prepare();
  // Only now: `prepare` reads .env.local and sets up what `next/server` needs.
  const services = await (await import("@/server/services")).services();
  const handle = app.getRequestHandler();
  const server = createServer((request, response) => void handle(request, response));
  server.on("upgrade", takeSockets(services));
  server.listen(port, hostname, () => {
    print(`http://localhost:${port}  phones ${services.desk ? "on" : "off"}, live voice ${services.desk?.liveVoice ? "on" : "off"}`);
    if (services.desk) void watch(services);
  });
}

serve().catch((error: unknown) => {
  reportError("starting the server", error);
  process.exit(1);
});
