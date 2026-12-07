/**
 * Sealed tokens: encrypted, signed, expiring and bound to one purpose, so state can travel through Twilio's URLs and a
 * browser's cookies without being read, changed, or used for anything else. AES-256-GCM, base64url.
 */

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface Sealer {
  seal(purpose: string, data: unknown, expiresAt: number): string;
  /** Null for a token that is malformed, changed, expired, or sealed for another purpose. */
  open(purpose: string, token: string, now: number): unknown;
}

/** A separate key for each use, all from one secret. */
export function deriveKey(secret: string | Buffer, use: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "margin-call", use, 32));
}

export function encrypt(key: Buffer, text: string, boundTo: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(boundTo));
  return Buffer.concat([iv, cipher.update(text, "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64url");
}

/** Null when the text was changed, or belongs to another key or context. */
export function decrypt(key: Buffer, sealed: string, boundTo: string): string | null {
  const bytes = Buffer.from(sealed, "base64url");
  if (bytes.length <= IV_BYTES + TAG_BYTES) return null;
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(boundTo)).setAuthTag(bytes.subarray(-TAG_BYTES));
  try {
    return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES, -TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    // GCM reports tampering by throwing from final(). The caller only needs to know the token isn't valid.
    return null;
  }
}

export function sealer(secret: string): Sealer {
  const key = deriveKey(secret, "tokens");
  return {
    seal: (purpose, data, expiresAt) => encrypt(key, JSON.stringify([expiresAt, data]), purpose),
    open(purpose, token, now) {
      const text = decrypt(key, token, purpose);
      if (text === null) return null;
      const [expiresAt, data] = JSON.parse(text) as [number, unknown];
      return now < expiresAt ? data : null;
    },
  };
}
