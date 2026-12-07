/** Upstash Redis over its REST API: one POST per command, or several to /pipeline. */

import { KnownError } from "../log";
import type { SetOptions, Store } from "./store";

type Command = (string | number)[];
interface Reply {
  result?: unknown;
  error?: string;
}

const TIMEOUT_MS = 2_000;

export interface UpstashConfig {
  url: string;
  token: string;
}

export function upstashStore({ url, token }: UpstashConfig, send: typeof fetch = fetch): Store {
  const base = url.replace(/\/+$/, "");

  async function post(path: string, body: unknown): Promise<unknown> {
    const response = await send(`${base}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) throw new KnownError(`storage answered ${response.status}`);
    return response.json();
  }

  const unwrap = (reply: Reply): unknown => {
    if (reply.error !== undefined) throw new KnownError("storage rejected a command");
    return reply.result ?? null;
  };
  const run = async (command: Command) => unwrap((await post("", command)) as Reply);
  const runAll = async (commands: Command[]) => ((await post("/pipeline", commands)) as Reply[]).map(unwrap);

  return {
    async get<T>(key: string) {
      const json = await run(["GET", key]);
      return typeof json === "string" ? (JSON.parse(json) as T) : null;
    },
    async set(key: string, value: unknown, options: SetOptions = {}) {
      const command: Command = ["SET", key, JSON.stringify(value)];
      if (options.ttlSeconds) command.push("EX", Math.ceil(options.ttlSeconds));
      if (options.onlyIfNew) command.push("NX");
      if (options.onlyIfThere) command.push("XX");
      return (await run(command)) === "OK";
    },
    async delete(...keys: string[]) {
      if (keys.length) await run(["DEL", ...keys]);
    },
    async increment(key: string, by: number, ttlSeconds: number) {
      const [total] = await runAll([["INCRBY", key, by], ["EXPIRE", key, Math.ceil(ttlSeconds), "NX"]]);
      return Number(total);
    },
    async addToSet(key: string, member: string) {
      await run(["SADD", key, member]);
    },
    async removeFromSet(key: string, member: string) {
      await run(["SREM", key, member]);
    },
    async members(key: string) {
      const members = await run(["SMEMBERS", key]);
      return Array.isArray(members) ? members.filter((member) => typeof member === "string") : [];
    },
  };
}
