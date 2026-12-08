// node --test watcher/worker.test.mjs
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { minute } from "./worker.mjs";

const env = { WATCH_URL: "https://site.test", WATCH_SECRET: "secret" };
const realFetch = globalThis.fetch;
let clock;
let asked;
const time = { now: () => clock, sleep: async (ms) => void (clock += ms) };

/** Answers each look with the next of these: a number of phones, a status that means trouble, or the whole answer. */
function site(...answers) {
  globalThis.fetch = async (url, { method, headers }) => {
    asked.push({ at: clock, url, method, authorization: headers.authorization });
    const answer = answers[Math.min(asked.length, answers.length) - 1];
    return answer >= 400 ? new Response("{}", { status: answer }) : Response.json(typeof answer === "number" ? { lines: answer, failed: 0 } : answer);
  };
}

beforeEach(() => {
  clock = 1_000_000;
  asked = [];
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("looks at everyone, then three times at real money, 15 seconds apart", async () => {
  site(2);
  await minute(env, time);
  assert.deepEqual(asked.map(({ at, url }) => [at - 1_000_000, url]), [
    [0, "https://site.test/api/watch"],
    [15_000, "https://site.test/api/watch?only=real"],
    [30_000, "https://site.test/api/watch?only=real"],
    [45_000, "https://site.test/api/watch?only=real"],
  ]);
  assert.ok(asked.every(({ method, authorization }) => method === "POST" && authorization === "Bearer secret"));
});

test("stops after one look when no phone is connected", async () => {
  site(0);
  await minute(env, time);
  assert.equal(asked.length, 1);
});

test("looks at everyone again after a failure, carries on, and reports it", async () => {
  site(503, 1);
  await assert.rejects(minute(env, time), /1 looks had problems: The site answered 503/);
  assert.deepEqual(asked.map(({ url }) => url.endsWith("only=real")), [false, false, true, true]);
});

test("reports phones that the site couldn't check", async () => {
  site({ lines: 3, failed: 2 }, 3);
  await assert.rejects(minute(env, time), /1 looks had problems: 2 of 3 phones couldn't be checked/);
  assert.equal(asked.length, 4);
});

test("leaves out the looks that a slow one ran over, instead of catching up", async () => {
  site(1);
  const slow = globalThis.fetch;
  globalThis.fetch = async (...request) => {
    const answer = await slow(...request);
    if (asked.length === 1) clock += 20_000;
    return answer;
  };
  await minute(env, time);
  assert.deepEqual(asked.map(({ at }) => at - 1_000_000), [0, 30_000, 45_000]);
});
