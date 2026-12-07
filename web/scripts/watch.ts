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
/** With no phone connected there's nobody to ring. Still often enough that the site can tell it's running. */
const QUIET_MS = 40_000;
const LIMIT_MS = 65_000;

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const site = (process.env.WATCH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const secret = process.env.WATCH_SECRET;

const print = (text: string) => process.stdout.write(`${new Date().toLocaleTimeString()}  ${text}\n`);

async function pass(): Promise<{ text: string; quiet?: boolean }> {
  const response = await fetch(`${site}/api/watch`, { method: "POST", headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(LIMIT_MS) });
  const body = (await response.json()) as Record<string, unknown>;
  if (!response.ok) return { text: `the server answered ${response.status}: ${String(body.error)}` };
  return { text: `${body.lines} lines, ${body.rang} rang, ${body.backstops} backstops, ${body.failed} failed`, quiet: body.lines === 0 };
}

async function watch(): Promise<void> {
  print(`Watching through ${site}. Press Ctrl+C to stop.`);
  for (;;) {
    const started = Date.now();
    const { text, quiet = false } = await pass().catch((error: unknown) => ({ text: `no answer (${error instanceof Error ? error.name : "unknown error"})`, quiet: false }));
    print(text);
    await sleep(Math.max(1_000, (quiet ? QUIET_MS : EVERY_MS) - (Date.now() - started)));
  }
}

if (secret) void watch();
else {
  print("Set WATCH_SECRET in .env.local first.");
  process.exitCode = 1;
}
