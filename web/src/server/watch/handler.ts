/**
 * POST /api/watch, or /api/watch?only=real for a pass that skips play money. Only whoever runs the schedule may call it.
 * GET /api/watch tells anyone whether that schedule is running.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { HttpError, json } from "../http/http";
import type { Services } from "../services";
import { lastPass } from "./memory";
import { watchPass } from "./pass";

const digest = (text: string) => createHash("sha256").update(text).digest();

export async function watch(request: Request, services: Services): Promise<Response> {
  const { watchSecret } = services.config;
  if (!watchSecret || !services.desk) throw new HttpError(503, "not-set-up");
  const sent = request.headers.get("authorization") ?? "";
  // Hashed first, so the comparison always sees equal lengths.
  if (!timingSafeEqual(digest(sent), digest(`Bearer ${watchSecret}`))) throw new HttpError(401, "wrong-secret");
  return json(await watchPass(services, new URL(request.url).searchParams.get("only") === "real"));
}

/** Every visitor together costs the database one read in this many seconds. */
const SHARED_SECONDS = 30;

/**
 * With the dashboard closed, only the watcher rings a phone or asks the guard for the backstop. So anyone may check that it's running:
 * it is while its last full look is at most two and a half minutes old.
 */
export async function watching(_: Request, { store }: Services): Promise<Response> {
  const last = await lastPass(store);
  const body = { running: last !== null, lastLook: last === null ? null : new Date(last).toISOString() };
  return json(body, 200, { "cache-control": `public, max-age=0, s-maxage=${SHARED_SECONDS}` });
}
