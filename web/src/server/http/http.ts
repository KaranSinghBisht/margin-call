/** Reading requests and writing responses. Errors that leave here carry a short code and never any internals. */

import type { z } from "zod";
import { reportError } from "../log";

/** A problem to tell the browser about. `code` is part of the API: the site turns it into words. */
export class HttpError extends Error {
  override name = "HttpError";
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

/** Runs a handler and turns whatever it throws into a JSON error. */
export async function answer(where: string, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.code }, error.status);
    reportError(where, error);
    return json({ error: "unavailable" }, 503);
  }
}

/** The body as text. Counts while reading, because the content-length header is only a claim. */
async function readText(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new HttpError(413, "too-large");
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return text + decoder.decode();
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T, maxBytes = 4_096): Promise<z.output<T>> {
  // A form on another site can't send this type without asking the browser first.
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new HttpError(415, "not-json");
  const parsed = schema.safeParse(parseJson(await readText(request, maxBytes)));
  if (!parsed.success) throw new HttpError(400, "bad-request");
  return parsed.data;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "bad-request");
  }
}

export const readForm = async (request: Request, maxBytes = 16_384) => new URLSearchParams(await readText(request, maxBytes));

/**
 * Who to count a request against. Vercel sets the header itself, so it can be trusted there. Anywhere else a caller could
 * write their own, so everyone shares one count.
 */
export function callerOf(request: Request, serverless: boolean): string {
  const address = serverless ? request.headers.get("x-forwarded-for")?.split(",")[0].trim() : null;
  return address ? network(address) : "everyone";
}

/** One IPv6 customer usually has a whole /64, so count those together. */
function network(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address.slice(address.lastIndexOf(":") + 1);
  const [head, tail = ""] = address.toLowerCase().split("::");
  const groups = (part: string) => part.split(":").filter(Boolean);
  const gap = address.includes("::") ? Math.max(0, 8 - groups(head).length - groups(tail).length) : 0;
  return [...groups(head), ...Array<string>(gap).fill("0"), ...groups(tail)].slice(0, 4).join(":");
}
