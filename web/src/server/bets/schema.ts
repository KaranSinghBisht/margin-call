/** The parts of Jupiter's prediction API that we read. Anything else in its answers is ignored. */

import { z } from "zod";

/** Micro dollars as a string or a number: 1,000,000 is $1. */
const micro = z.union([z.string(), z.number()]).transform((value) => Number(value) / 1_000_000).pipe(z.number());
const microOrNull = micro.nullable().optional().transform((value) => value ?? null);
/** Seconds since 1970, as a string or a number. */
const seconds = z.union([z.string(), z.number()]).nullable().optional().transform((value) => (value === null || value === undefined ? null : Number(value) * 1_000));
const words = z.string().max(400);

export const pricing = z.object({ buyYesPriceUsd: micro, sellYesPriceUsd: micro, buyNoPriceUsd: micro, sellNoPriceUsd: micro });

export const market = z.object({
  marketId: words,
  title: words.default(""),
  status: z.string().max(40),
  result: z.string().max(40).nullable().optional(),
  closeTime: seconds,
  pricing: pricing.nullable().optional(),
});

export const eventSummary = z.object({
  eventId: words,
  isActive: z.boolean().optional(),
  isLive: z.boolean().optional(),
  metadata: z.object({ title: words.default(""), closeTime: z.string().max(40).nullable().optional() }).optional(),
});

export const eventList = z.object({ data: z.array(eventSummary).max(100) });

export const eventWithMarkets = eventSummary.extend({ markets: z.array(market).max(200).default([]) });

export const position = z.object({
  pubkey: words,
  marketId: words,
  isYes: z.boolean(),
  contractsDecimal: z.union([z.string(), z.number()]).transform(Number).pipe(z.number()),
  totalCostUsd: micro,
  avgPriceUsd: micro,
  markPriceUsd: microOrNull,
  valueUsd: microOrNull,
  pnlUsd: microOrNull,
  payoutUsd: micro.optional(),
  claimable: z.boolean().default(false),
  claimed: z.boolean().default(false),
  eventMetadata: z.object({ title: words.default(""), isLive: z.boolean().optional(), closeTime: seconds }).optional(),
  marketMetadata: z.object({ title: words.default(""), status: z.string().max(40).optional(), result: z.string().max(40).nullable().optional(), closeTime: seconds }).optional(),
});

export const positionList = z.object({ data: z.array(position).max(200) });

export type JupMarket = z.output<typeof market>;
export type JupPosition = z.output<typeof position>;
export type JupEvent = z.output<typeof eventWithMarkets>;
