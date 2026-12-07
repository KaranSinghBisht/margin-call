/** Phone numbers: encrypted, findable without decrypting, and masked for anything that leaves the server. */

import { createHmac } from "node:crypto";
import { decrypt, deriveKey, encrypt } from "./seal";

/** "+919876543210" → "+91 •••• 3210" */
export function maskPhone(phone: string): string {
  const country = /^\+(1|7|[2-9]\d)/.exec(phone)?.[0] ?? "+";
  return `${country} •••• ${phone.slice(-4)}`;
}

export interface PhoneVault {
  /** Bound to the wallet, so a stored number can't be moved to another line. */
  encrypt(phone: string, wallet: string): string;
  decrypt(sealed: string, wallet: string): string | null;
  /** The same number always gives the same index, but the index says nothing about the number without the key. */
  index(phone: string): string;
}

export function phoneVault(secret: string): PhoneVault {
  const key = deriveKey(secret, "phone numbers");
  const indexKey = deriveKey(secret, "phone index");
  return {
    encrypt: (phone, wallet) => encrypt(key, phone, `phone:${wallet}`),
    decrypt: (sealed, wallet) => decrypt(key, sealed, `phone:${wallet}`),
    index: (phone) => createHmac("sha256", indexKey).update(phone).digest("base64url"),
  };
}
