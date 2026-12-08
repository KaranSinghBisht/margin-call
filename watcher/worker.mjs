/**
 * The watcher as a Cloudflare Worker, so that nobody's computer has to stay on. Like web/scripts/watch.ts, it looks at every phone once a
 * minute, and three times in between at real money that is close to its line. The free plan is enough.
 *
 *   cd watcher                                first put your own site's address into wrangler.jsonc: the secret is sent there
 *   npx wrangler deploy
 *   npx wrangler secret put WATCH_SECRET      the same one as the site's
 */

const EVERY_MS = 15_000;
const LOOKS = 4;
const LIMIT_MS = 65_000;

const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One look through the site. Returns how many phones are connected, and how many of them it couldn't check. */
async function look({ WATCH_URL, WATCH_SECRET }, onlyReal) {
  const response = await fetch(`${WATCH_URL}/api/watch${onlyReal ? "?only=real" : ""}`, {
    method: "POST",
    headers: { authorization: `Bearer ${WATCH_SECRET}` },
    signal: AbortSignal.timeout(LIMIT_MS),
  });
  if (!response.ok) throw new Error(`The site answered ${response.status}`);
  return response.json();
}

/** A minute of watching. A look that fails doesn't stop the next one, and one that would come late is left out, so that they never pile up. */
export async function minute(env, { sleep = rest, now = Date.now } = {}) {
  const started = now();
  const problems = [];
  let sawEveryone = false;
  for (let round = 0; round < LOOKS; round++) {
    const due = started + round * EVERY_MS;
    if (round > 0 && now() > due) continue;
    await sleep(Math.max(0, due - now()));
    try {
      const { lines, failed } = await look(env, sawEveryone);
      sawEveryone = true;
      if (failed > 0) problems.push(new Error(`${failed} of ${lines} phones couldn't be checked`));
      // Nobody to ring.
      if (lines === 0) break;
    } catch (problem) {
      problems.push(problem);
    }
  }
  // Shows up as a failed run in Cloudflare's dashboard.
  if (problems.length > 0) throw new AggregateError(problems, `${problems.length} looks had problems: ${problems[0].message}`);
}

export default {
  scheduled: (_event, env, context) => context.waitUntil(minute(env)),
};
