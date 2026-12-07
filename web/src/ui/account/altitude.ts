import type { PositionFacts } from "@/core";

const KNEE = 1.5;
const CEILING = 60;

/**
 * How high a position flies above its liquidation price: 0 on the ground, 1 at the top of the picture. A log scale,
 * because the last few percent matter most.
 */
export function altitudeOf(distancePct: number): number {
  const distance = Math.max(0, Math.min(CEILING, distancePct));
  return Math.log(1 + distance / KNEE) / Math.log(1 + CEILING / KNEE);
}

/** The price at which a position comes within `linePct` of liquidation, if nothing else in the account changes. */
export function priceAtLine({ side, liquidationPrice }: PositionFacts, linePct: number): number | null {
  if (liquidationPrice === null) return null;
  return liquidationPrice / (side === "long" ? 1 - linePct / 100 : 1 + linePct / 100);
}
