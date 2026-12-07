/** Proves that a request comes from the owner of a wallet: a fresh signature over a text that names our site. */

import { address, getBase64Encoder, getPublicKeyFromAddress, isAddress, signatureBytes, verifySignature } from "@solana/kit";
import { createHash } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../http/http";
import type { Services } from "../services";

const MAX_AGE_MS = 5 * 60_000;
/** Phones and laptops can run a little ahead. */
const MAX_AHEAD_MS = 60_000;

export const proofFields = {
  wallet: z.string().refine((text) => isAddress(text), "not an address"),
  /** `new Date().toISOString()` */
  signedAt: z.iso.datetime({ precision: 3 }),
  /** The wallet's 64-byte signature in base64. */
  signature: z.string().length(88).regex(/^[A-Za-z0-9+/]{86}==$/),
};

export interface Proof {
  wallet: string;
  signedAt: string;
  signature: string;
}

/**
 * The host this request came from, if it is our own site. Stops other sites from using a visitor's session, or a signature
 * they talked someone into.
 */
export function ownHost(request: Request, { baseUrl, development }: Services["config"]): string {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin") ?? "";
  const ours = baseUrl !== null && host === new URL(baseUrl).host;
  const local = development && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  if (!(ours || local) || !URL.canParse(origin) || new URL(origin).host !== host) throw new HttpError(403, "wrong-site");
  return host;
}

async function signedBy(wallet: string, message: string, signature: string): Promise<boolean> {
  const key = await getPublicKeyFromAddress(address(wallet));
  return verifySignature(key, signatureBytes(new Uint8Array(getBase64Encoder().encode(signature))), new TextEncoder().encode(message));
}

/** Throws unless the wallet signed exactly this message, in the last five minutes, for the first time. */
export async function checkProof({ store, now }: Services, { wallet, signedAt, signature }: Proof, message: string): Promise<void> {
  const age = now() - Date.parse(signedAt);
  if (age > MAX_AGE_MS || age < -MAX_AHEAD_MS) throw new HttpError(401, "expired");
  if (!(await signedBy(wallet, message, signature).catch(() => false))) throw new HttpError(401, "bad-signature");
  // By message, not by signature, because one message can have more than one valid signature.
  const used = `signed:${createHash("sha256").update(message).digest("base64url")}`;
  if (!(await store.set(used, 1, { onlyIfNew: true, ttlSeconds: (MAX_AGE_MS + MAX_AHEAD_MS) / 1000 }))) throw new HttpError(401, "expired");
}
