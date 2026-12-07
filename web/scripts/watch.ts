/**
 * Runs the watcher: asks the server for one pass every 15 seconds until you stop it.
 *
 *   pnpm watch                                  the site on localhost:3000
 *   WATCH_URL=https://your-site pnpm watch      a deployed site
 *
 * Reads WATCH_SECRET from the environment or from .env.local.
 */

import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const EVERY_MS = 15_000;
const LIMIT_MS = 65_000;

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const site = (process.env.WATCH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const secret = process.env.WATCH_SECRET;

const print = (text: string) => process.stdout.write(`${new Date().toLocaleTimeString()}  ${text}\n`);

async function pass(): Promise<string> {
  const response = await fetch(`${site}/api/watch`, { method: "POST", headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(LIMIT_MS) });
  const body = (await response.json()) as Record<string, unknown>;
  if (!response.ok) return `the server answered ${response.status}: ${String(body.error)}`;
  return `${body.lines} lines, ${body.rang} rang, ${body.backstops} backstops, ${body.failed} failed`;
}

async function watch(): Promise<void> {
  print(`Watching through ${site}. Press Ctrl+C to stop.`);
  for (;;) {
    const started = Date.now();
    print(await pass().catch((error: unknown) => `no answer (${error instanceof Error ? error.name : "unknown error"})`));
    await sleep(Math.max(1_000, EVERY_MS - (Date.now() - started)));
  }
}

if (secret) void watch();
else {
  print("Set WATCH_SECRET in .env.local first.");
  process.exitCode = 1;
}
