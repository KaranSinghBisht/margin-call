/** Checks the ID token that Google's sign-in button hands to the page, against Google's own public keys. */

import { createPublicKey, verify, type JsonWebKey } from "node:crypto";
import { z } from "zod";

const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const KEYS_TTL_MS = 3600_000;
/** Someone could make up key ids to have us ask Google again and again. */
const ASK_AGAIN_AFTER_MS = 60_000;
const CLOCK_SKEW_S = 60;
const ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

const keyList = z.object({ keys: z.array(z.looseObject({ kid: z.string(), kty: z.literal("RSA"), n: z.string(), e: z.string() })) });
const header = z.object({ alg: z.literal("RS256"), kid: z.string() });
const claims = z.object({ iss: z.string(), aud: z.string(), sub: z.string().min(1).max(255), exp: z.number(), iat: z.number() });

export interface GoogleCheck {
  clientId: string;
  /** Google's id for the person, or null if the token isn't genuine, isn't for us or has expired. Throws if Google can't be reached. */
  subjectOf(token: string): Promise<string | null>;
}

const decode = <T extends z.ZodType>(part: string, schema: T): z.output<T> | null => {
  try {
    return schema.safeParse(JSON.parse(Buffer.from(part, "base64url").toString("utf8"))).data ?? null;
  } catch {
    // Not JSON, so not a token. The caller treats that like any other bad one.
    return null;
  }
};

export function googleCheck(clientId: string, now: () => number, load: typeof fetch = fetch): GoogleCheck {
  let cached: { at: number; keys: Map<string, JsonWebKey> } | null = null;

  async function keyFor(kid: string): Promise<JsonWebKey | null> {
    const age = cached ? now() - cached.at : Infinity;
    if (!cached || age > KEYS_TTL_MS || (!cached.keys.has(kid) && age > ASK_AGAIN_AFTER_MS)) {
      const response = await load(KEYS_URL, { signal: AbortSignal.timeout(5_000), cache: "no-store" });
      if (!response.ok) throw new Error(`Google's keys answered ${response.status}`);
      const { keys } = keyList.parse(await response.json());
      cached = { at: now(), keys: new Map(keys.map(({ kid: id, kty, n, e }) => [id, { kty, n, e }])) };
    }
    return cached.keys.get(kid) ?? null;
  }

  return {
    clientId,
    async subjectOf(token) {
      const [head, body, signature, ...rest] = token.split(".");
      if (!head || !body || !signature || rest.length) return null;
      const key = await keyOf(head);
      if (!key || !verify("RSA-SHA256", Buffer.from(`${head}.${body}`), createPublicKey({ key, format: "jwk" }), Buffer.from(signature, "base64url"))) return null;
      const said = decode(body, claims);
      const seconds = now() / 1000;
      const good = said && ISSUERS.includes(said.iss) && said.aud === clientId && seconds < said.exp + CLOCK_SKEW_S && seconds > said.iat - CLOCK_SKEW_S;
      return good ? said.sub : null;
    },
  };

  async function keyOf(head: string): Promise<JsonWebKey | null> {
    const parsed = decode(head, header);
    return parsed && keyFor(parsed.kid);
  }
}
