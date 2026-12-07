/** GET /api/account: the facts of any wallet. Read-only, and all of it is public on-chain. */

import { isAddress } from "@solana/kit";
import { callerOf, json } from "../http/http";
import { within } from "../limits";
import { reportError } from "../log";
import type { Services } from "../services";

const READS = { name: "account", max: 60, seconds: 60 };

export async function account(request: Request, { phoenix, store, config }: Services): Promise<Response> {
  const none = (reason: "no-account" | "bad-address" | "too-many" | "unavailable", status: number) => json({ facts: null, reason }, status);
  const wallet = new URL(request.url).searchParams.get("wallet")?.trim() ?? "";
  if (!isAddress(wallet)) return none("bad-address", 400);
  try {
    if (!(await within(store, READS, callerOf(request, config.serverless)))) return none("too-many", 429);
    const found = await phoenix.readAccount(wallet);
    return found ? json({ facts: found.facts }) : none("no-account", 200);
  } catch (error) {
    reportError("reading an account", error);
    return none("unavailable", 503);
  }
}
