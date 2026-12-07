/** What a price would do to a position. Entry, size and liquidation price are taken as they are now. */

import type { PriceTarget } from "../hear/amounts";
import type { PositionFacts } from "../types";

export interface WhatIf {
  price: number;
  pnlUsd: number;
  /** Compared with the position's profit right now. */
  changeUsd: number;
  /** The price is at or past the liquidation price. */
  liquidated: boolean;
  /** Percent from the new price to liquidation, when not liquidated. */
  distancePct: number | null;
}

const direction = (position: Pick<PositionFacts, "side">) => (position.side === "long" ? 1 : -1);

/** Percent from a price to liquidation. 0 when the price is at or past it, null when it can't be reached. */
export function distanceAt(position: PositionFacts, price: number): number | null {
  if (position.liquidationPrice === null) return null;
  const room = (price - position.liquidationPrice) * direction(position);
  if (room <= 0) return 0;
  return price > 0 ? (room / price) * 100 : null;
}

export function whatIf(position: PositionFacts, price: number): WhatIf {
  const pnlUsd = position.pnlUsd + (price - position.markPrice) * position.size * direction(position);
  const distancePct = distanceAt(position, price);
  return {
    price,
    pnlUsd,
    changeUsd: pnlUsd - position.pnlUsd,
    liquidated: distancePct === 0,
    distancePct: distancePct === 0 ? null : distancePct,
  };
}

/** Turns "60", "down 10 percent" or "10 percent against me" into a price for this market. */
export function resolveTarget(position: Pick<PositionFacts, "side" | "markPrice">, target: PriceTarget): number {
  const mark = position.markPrice;
  switch (target.by) {
    case "percent":
      return Math.max(0, mark * (1 + target.percent / 100));
    case "dollars":
      return Math.max(0, mark + target.dollars);
    case "against":
      return Math.max(0, mark * (1 - (direction(position) * target.percent) / 100));
    case "price":
      return spokenThousands(target.price, mark);
  }
}

/** "Bitcoin goes to ninety" means 90 thousand: scale up when only that lands near the market. */
function spokenThousands(price: number, mark: number): number {
  const near = (value: number) => value > mark / 5 && value < mark * 5;
  return price > 0 && !near(price) && near(price * 1_000) ? price * 1_000 : price;
}
