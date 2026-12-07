/** Accounts for the tests. The SOL long is the practice account at the moment the phone rings. */

import type { AccountFacts, PositionFacts } from "./types";

export const solLong: PositionFacts = {
  symbol: "SOL",
  spoken: "SOL",
  assetId: 0,
  side: "long",
  size: 56,
  entryPrice: 71.25,
  markPrice: 66.91,
  notionalUsd: 3746.96,
  pnlUsd: -243.04,
  pnlPct: -6.0912,
  liquidationPrice: 63.59,
  distancePct: 4.9619,
  fundingUsd: -1.2,
  hasStopLoss: false,
};

export const btcShort: PositionFacts = {
  symbol: "BTC",
  spoken: "bitcoin",
  assetId: 1,
  side: "short",
  size: 0.5,
  entryPrice: 98_000,
  markPrice: 97_124,
  notionalUsd: 48_562,
  pnlUsd: 438,
  pnlPct: 0.8939,
  liquidationPrice: 110_000,
  distancePct: 13.2573,
  fundingUsd: 12.4,
  hasStopLoss: true,
};

export function account(positions: PositionFacts[], change: Partial<AccountFacts> = {}): AccountFacts {
  const pnlUsd = positions.reduce((sum, position) => sum + position.pnlUsd, 0);
  return {
    source: "live",
    wallet: "11111111111111111111111111111111",
    asOf: 1_796_300_000_000,
    collateralUsd: 500,
    equityUsd: 500 + pnlUsd,
    pnlUsd,
    maintenanceUsd: 75,
    positions,
    ...change,
  };
}

export const oneLong = account([solLong]);
export const twoPositions = account([solLong, btcShort]);
export const empty = account([], { equityUsd: 500 });
