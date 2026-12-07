/**
 * Runs the watcher until you stop it: real accounts every 15 seconds once something gets close, everything else every minute.
 *
 *   pnpm watch                                  the site on localhost:3000
 *   WATCH_URL=https://your-site pnpm watch      a deployed site
 *
 * Reads WATCH_SECRET from the environment or from .env.local.
 */

import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const EVERY_MS = 15_000;
/** Every fourth pass looks at everyone. */
const ALL_EVERY = 4;
/** With no phone connected there's nobody to ring. Still often enough that the site can tell it's running. */
const QUIET_MS = 40_000;
const LIMIT_MS = 65_000;

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const site = (process.env.WATCH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const secret = process.env.WATCH_SECRET;

const print = (text: string) => process.stdout.write(`${new Date().toLocaleTimeString()}  ${text}\n`);

interface Passed {
  text: string;
  /** No phone is connected. */
  quiet?: boolean;
}

async function pass(onlyReal: boolean): Promise<Passed> {
  const response = await fetch(`${site}/api/watch${onlyReal ? "?only=real" : ""}`, { method: "POST", headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(LIMIT_MS) });
  const body = (await response.json()) as Record<string, unknown>;
  if (!response.ok) return { text: `the server answered ${response.status}: ${String(body.error)}` };
  return { text: `${body.lines} lines, ${body.rang} rang, ${body.backstops} backstops, ${body.failed} failed`, quiet: body.lines === 0 };
}

async function watch(): Promise<void> {
  print(`Watching through ${site}. Press Ctrl+C to stop.`);
  let empty = true;
  for (let round = 0; ; round++) {
    const started = Date.now();
    const { text, quiet = false }: Passed = await pass(!empty && round % ALL_EVERY !== 0).catch((error: unknown) => ({ text: `no answer (${error instanceof Error ? error.name : "unknown error"})`, quiet: false }));
    print(text);
    empty = quiet;
    await sleep(Math.max(1_000, (quiet ? QUIET_MS : EVERY_MS) - (Date.now() - started)));
  }
}

if (secret) void watch();
else {
  print("Set WATCH_SECRET in .env.local first.");
  process.exitCode = 1;
}
