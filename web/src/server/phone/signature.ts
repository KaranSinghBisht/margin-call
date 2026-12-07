/**
 * Checks that a webhook came from Twilio. The signature is an HMAC-SHA1, keyed with the account's auth token, over the
 * exact URL Twilio called followed by every POST field, sorted by name, as name then value.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

export function twilioSignature(authToken: string, url: string, fields: URLSearchParams): string {
  const sorted = [...new Set(fields.keys())].sort();
  const body = sorted.map((name) => [...new Set(fields.getAll(name))].sort().map((value) => name + value).join("")).join("");
  return createHmac("sha1", authToken).update(url + body, "utf8").digest("base64");
}

export function isFromTwilio(authToken: string, signature: string | null, url: string, fields: URLSearchParams): boolean {
  if (!signature) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, fields));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
