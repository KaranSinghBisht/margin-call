/** The parts of Phoenix's API responses this server reads. Anything else in them is ignored. */

import { z } from "zod";

const numeric = z.union([z.number(), z.string()]).transform((value, context) => {
  const parsed = Number(value);
  if (value !== "" && Number.isFinite(parsed)) return parsed;
  context.addIssue("not a number");
  return z.NEVER;
});

/** The docs promise plain strings, the API sends `{ value, decimals, ui }`. Both give the same number. */
const amount = z.union([numeric, z.object({ ui: numeric }).transform(({ ui }) => ui)]);

const triggers = z.array(z.unknown()).nullish().transform((list) => (list?.length ?? 0) > 0);

const position = z.object({
  symbol: z.string(),
  basePositionLots: numeric,
  entryPriceUsd: numeric,
  virtualQuotePositionLots: numeric,
  accumulatedFundingQuoteLots: numeric,
  stopLossTriggers: triggers,
  conditionalStopLossTriggers: triggers,
});

const margin = z.object({
  unrealizedPnl: amount,
  portfolioValue: amount,
  maintenanceMargin: amount,
  riskTier: z.string(),
  positions: z.record(z.string(), z.object({ positionValue: amount, liquidationPrice: amount })),
});

const subaccount = z.object({
  subaccountIndex: z.number().int().min(0).max(255),
  /** Raw quote lots: 515976350661 is $515,976.35. */
  collateral: numeric,
  margin: margin.nullish(),
  positions: z.array(position).nullish().transform((list) => list ?? []),
  triggers: z
    .array(z.object({ symbol: z.string(), stopLossTriggers: triggers, conditionalStopLossTriggers: triggers }))
    .nullish()
    .transform((list) => list ?? []),
});

export const traderState = z.object({
  authority: z.string(),
  traderPdaIndex: z.number().int().min(0).max(255),
  snapshot: z.object({
    capabilities: z.object({ state: z.string() }).nullish(),
    subaccounts: z.array(subaccount).nullish().transform((list) => list ?? []),
  }),
});

export type TraderState = z.output<typeof traderState>;
export type Subaccount = z.output<typeof subaccount>;

export const marketList = z.array(
  z.object({
    symbol: z.string(),
    assetId: z.number().int(),
    marketPubkey: z.string(),
    splinePubkey: z.string(),
    baseLotsDecimals: z.number().int(),
    metadata: z.object({ name: z.string().nullish(), assetClass: z.string().nullish() }).nullish(),
    marketStatus: z.string().nullish(),
    isolatedOnly: z.boolean().nullish(),
    takerFee: z.number().nullish(),
    leverageTiers: z.array(z.object({ maxLeverage: z.number() })).nullish(),
    riskFactors: z.object({ maintenanceBps: z.number() }).nullish(),
  }),
);

export const latestStats = z.object({ markets: z.array(z.object({ symbol: z.string(), mark_price: z.number() })) });

export const exchangeKeys = z.object({
  perpAssetMap: z.string(),
  globalTraderIndex: z.array(z.string()).min(1),
  activeTraderBuffer: z.array(z.string()).min(1),
});
