/**
 * POST /api/think: one typed or spoken question from the site. The built-in answers go first and the model gets the rest.
 * Nothing here can trade. It is open to everyone, so it is limited by caller and by the model's daily budget.
 */

import { isAddress } from "@solana/kit";
import { z } from "zod";
import { quickAnswer, type AccountFacts } from "@/core";
import { callerOf, HttpError, json, readJson } from "../http/http";
import { withinAll } from "../limits";
import type { Services } from "../services";

const PER_MINUTE = { name: "think", max: 12, seconds: 60 };
const PER_DAY = { name: "think-day", max: 150, seconds: 24 * 3600 };
/** The page stops waiting after six seconds. */
const MODEL_MS = 4_000;
const MAX_BYTES = 16_384;

const amount = z.number().min(-1e12).max(1e12);
const positive = z.number().min(0).max(1e12);
const name = z.string().regex(/^[\w .&()-]{1,40}$/);

const position = z.object({
  symbol: name,
  spoken: name,
  assetId: z.number().int().min(0),
  side: z.enum(["long", "short"]),
  size: positive,
  entryPrice: positive,
  markPrice: positive,
  notionalUsd: positive,
  pnlUsd: amount,
  pnlPct: amount.nullable(),
  liquidationPrice: positive.nullable(),
  distancePct: positive.nullable(),
  fundingUsd: amount.nullable(),
  hasStopLoss: z.boolean(),
});

/** The practice account comes from the page. A real account is always looked up here instead. */
const practiceFacts = z.object({
  source: z.literal("replay"),
  wallet: z.literal("practice"),
  asOf: positive.max(1e14),
  collateralUsd: amount,
  equityUsd: amount,
  pnlUsd: amount,
  maintenanceUsd: amount,
  positions: z.array(position).max(10),
});

const question = z.string().trim().min(1).max(200);
const body = z.union([
  z.object({ question, wallet: z.string().refine((text) => isAddress(text), "not an address") }),
  z.object({ question, facts: practiceFacts }),
]);

export async function think(request: Request, services: Services): Promise<Response> {
  const { store, config, model, phoenix } = services;
  const caller = callerOf(request, config.serverless);
  if (!(await withinAll(store, [[PER_MINUTE, caller], [PER_DAY, caller]]))) throw new HttpError(429, "too-many");
  const asked = await readJson(request, body, MAX_BYTES);
  const facts: AccountFacts | undefined = "facts" in asked ? asked.facts : (await phoenix.readAccount(asked.wallet))?.facts;
  if (!facts) throw new HttpError(404, "no-account");
  const { say, needsModel } = quickAnswer(asked.question, facts);
  if (!needsModel || !model) return json({ say });
  return json({ say: await model.answer(asked.question, facts, MODEL_MS) });
}
