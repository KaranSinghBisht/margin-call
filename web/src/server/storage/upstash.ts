/** Upstash Redis over its REST API: one POST per command, or several to /pipeline. */

import { KnownError } from "../log";
import type { Change, SetOptions, Store } from "./store";

type Command = (string | number)[];
interface Reply {
  result?: unknown;
  error?: string;
}

const TIMEOUT_MS = 2_000;

/** Redis runs a script without letting anything else in between. Keys go in by number, so that KEYS lists every one. */
const COMMIT = `
local change = cjson.decode(ARGV[1])
for _, pair in ipairs(change.expect) do
  local now = redis.call('GET', KEYS[pair[1]])
  if pair[2] == '' then
    if now then return 0 end
  elseif now ~= pair[2] then
    return 0
  end
end
for _, one in ipairs(change.set) do
  if one[3] > 0 then redis.call('SET', KEYS[one[1]], one[2], 'EX', one[3]) else redis.call('SET', KEYS[one[1]], one[2]) end
end
for _, one in ipairs(change.remove) do redis.call('DEL', KEYS[one[1]]) end
for _, pair in ipairs(change.join) do redis.call('SADD', KEYS[pair[1]], pair[2]) end
for _, pair in ipairs(change.leave) do redis.call('SREM', KEYS[pair[1]], pair[2]) end
return 1`;

/** No JSON value is an empty string, so that can stand for a missing key. */
function commitCommand({ expect, set = [], remove = [], join = [], leave = [] }: Change): Command {
  const keys: string[] = [];
  const place = (key: string) => (keys.includes(key) ? keys.indexOf(key) + 1 : keys.push(key));
  const change = {
    expect: expect.map(([key, value]) => [place(key), value === null ? "" : JSON.stringify(value)]),
    set: set.map(([key, value, ttlSeconds = 0]) => [place(key), JSON.stringify(value), Math.ceil(ttlSeconds)]),
    remove: remove.map((key) => [place(key)]),
    join: join.map(([key, member]) => [place(key), member]),
    leave: leave.map(([key, member]) => [place(key), member]),
  };
  return ["EVAL", COMMIT, keys.length, ...keys, JSON.stringify(change)];
}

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
    async getMany(keys: readonly string[]) {
      const found = keys.length ? await run(["MGET", ...keys]) : [];
      if (!Array.isArray(found) || found.length !== keys.length) throw new KnownError("storage sent the wrong number of values");
      return found.map((json: unknown) => (typeof json === "string" ? (JSON.parse(json) as unknown) : null));
    },
    async set(key: string, value: unknown, options: SetOptions = {}) {
      const command: Command = ["SET", key, JSON.stringify(value)];
      if (options.ttlSeconds) command.push("EX", Math.ceil(options.ttlSeconds));
      if (options.onlyIfNew) command.push("NX");
      return (await run(command)) === "OK";
    },
    async delete(...keys: string[]) {
      if (keys.length) await run(["DEL", ...keys]);
    },
    commit: async (change: Change) => Number(await run(commitCommand(change))) === 1,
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
