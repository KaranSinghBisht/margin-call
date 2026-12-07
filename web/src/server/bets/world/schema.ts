/** The parts of World's API that we read. Anything else in its answers is ignored. */

import { z } from "zod";

const words = z.string().max(400);
/** A share of a dollar from 0 to 1, as a string. */
const share = z.union([z.string(), z.number()]).nullable().optional().transform((value) => (value === null || value === undefined ? null : Number(value))).pipe(z.number().nullable());
/** CASH and outcome tokens have six decimals. */
const units = z.union([z.string(), z.number()]).transform((value) => Number(value) / 1_000_000).pipe(z.number());
const unitsOrNull = units.nullable().optional().transform((value) => value ?? null);
const seconds = z.number().nullable().optional().transform((value) => (value === null || value === undefined ? null : value * 1_000));
const side = z.enum(["yes", "no"]);

export const position = z.object({
  marketTicker: words,
  eventTicker: words,
  marketTitle: words,
  outcome: side,
  outcomeMint: words,
  size: units,
  avgEntryPrice: share,
  costBasisUsd: units,
  markPrice: share,
  marketValueUsd: unitsOrNull,
  unrealizedPnlUsd: unitsOrNull,
  status: z.string().max(40),
});
export const positionList = z.object({ positions: z.array(position).max(1_000) });

/** A trade, a payout or a loss. World pays winners out by itself, so a win shows up here and not among the positions. */
export const activity = z.object({
  kind: z.string().max(40),
  signature: words,
  eventIndex: z.number(),
  blockTimestamp: z.number().transform((value) => value * 1_000),
  marketTicker: words,
  eventTicker: words,
  marketTitle: words,
  outcome: side,
  outcomeMint: words,
  outcomeAmount: units,
  totalUsd: unitsOrNull,
  avgEntryPrice: share,
  realizedPnlUsd: unitsOrNull,
});
export const activityList = z.object({ activity: z.array(activity).max(200) });

export const event = z.object({ ticker: words, title: words.default("") });

/** "SOL Up or Down": will the price be higher when it closes than when it opened? */
const upOrDown = z.object({ ticker: words, status: z.string().max(40), yesSubTitle: words.nullable().optional(), yesBid: share, yesAsk: share, openTime: seconds, closeTime: seconds });
export const eventList = z.object({ events: z.array(z.object({ ticker: words, title: words.default(""), markets: z.array(upOrDown).max(200).nullable().optional() })).max(200) });

export type WorldPosition = z.output<typeof position>;
export type WorldActivity = z.output<typeof activity>;
export type WorldEvents = z.output<typeof eventList>["events"];
