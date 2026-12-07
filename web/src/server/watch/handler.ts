/** POST /api/watch, or /api/watch?only=real for a pass that skips play money. Only whoever runs the schedule may call it. */

import { createHash, timingSafeEqual } from "node:crypto";
import { HttpError, json } from "../http/http";
import type { Services } from "../services";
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
