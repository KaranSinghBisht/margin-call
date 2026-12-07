/** Our service key, which may shrink positions through the guard and nothing else. */

import { createKeyPairSignerFromBytes, getBase58Encoder, type KeyPairSigner } from "@solana/kit";
import { KnownError } from "../log";

/** Accepts a base58 secret key, or the JSON array that solana-keygen writes. */
export async function operatorFrom(secret: string): Promise<KeyPairSigner> {
  try {
    const bytes = secret.startsWith("[") ? Uint8Array.from(JSON.parse(secret) as number[]) : new Uint8Array(getBase58Encoder().encode(secret));
    return await createKeyPairSignerFromBytes(bytes);
  } catch {
    // The original error could quote the key.
    throw new KnownError("OPERATOR_SECRET_KEY isn't a valid 64-byte secret key");
  }
}
