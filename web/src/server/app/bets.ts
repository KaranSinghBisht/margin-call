/** Play bets placed and sold from the dashboard. The server finds the market and its price; the request only names them. */

import { z } from "zod";
import { placePlayBet, sellPlayBet } from "../bets/play";
import { readJson } from "../http/http";
import type { Services } from "../services";
import { show, userOf } from "./change";

const marketId = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const newBetBody = z.object({ marketId, side: z.enum(["yes", "no"]), usd: z.number().min(1).max(1_000) });

export async function newBet(request: Request, services: Services): Promise<Response> {
  const user = await userOf(request, services);
  const { marketId: id, side, usd } = await readJson(request, newBetBody);
  const placed = await placePlayBet(services, user, id, side, usd);
  return show(services, user, placed ? undefined : "failed");
}

export async function soldBet(request: Request, services: Services): Promise<Response> {
  const user = await userOf(request, services);
  const { id } = await readJson(request, z.object({ id: z.string().regex(/^[A-Za-z0-9_:-]{1,120}$/) }));
  const sold = await sellPlayBet(services, user, id);
  return show(services, user, sold ? undefined : "failed");
}
