/** Jupiter's answers in the shape that the voice and the site know. */

import { betName } from "@/core/bets/names";
import type { BetFacts } from "@/core/bets/types";
import type { BetMarket, BetSide } from "@/core/bets/wallet";
import type { JupMarket, JupPosition } from "./schema";

const sideOf = (result: string | null | undefined): BetSide | null => {
  const value = result?.toLowerCase();
  return value === "yes" || value === "no" ? value : null;
};

/** One of a wallet's real bets. Null for one that's over and done: lost, or won and claimed already. */
export function liveBet(position: JupPosition): BetFacts | null {
  const side: BetSide = position.isYes ? "yes" : "no";
  const result = sideOf(position.marketMetadata?.result);
  const status = result ? (result === side ? "won" : "lost") : position.claimable ? "won" : "open";
  if (status === "lost" || (status === "won" && position.claimed)) return null;
  return {
    id: position.pubkey,
    marketId: position.marketId,
    spoken: betName(position.eventMetadata?.title ?? "", position.marketMetadata?.title ?? "", position.isYes),
    side,
    contracts: position.contractsDecimal,
    avgPrice: position.avgPriceUsd,
    price: position.markPriceUsd,
    costUsd: position.totalCostUsd,
    valueUsd: position.valueUsd,
    pnlUsd: position.pnlUsd,
    payoutUsd: position.payoutUsd ?? position.contractsDecimal,
    status,
    live: position.eventMetadata?.isLive ?? false,
    closesAt: position.marketMetadata?.closeTime ?? position.eventMetadata?.closeTime ?? null,
  };
}

/** Open bets first, the biggest first. */
export const sortBets = (bets: BetFacts[]) => [...bets].sort((a, b) => Number(a.status !== "open") - Number(b.status !== "open") || (b.valueUsd ?? b.payoutUsd) - (a.valueUsd ?? a.payoutUsd));

/** Null for an open market without prices: it isn't worth nothing, we just don't know. */
export function betMarket(market: JupMarket, live = false): BetMarket | null {
  if (market.status === "open" && !market.pricing) return null;
  const { sellYesPriceUsd = 0, sellNoPriceUsd = 0 } = market.pricing ?? {};
  return { open: market.status === "open", result: sideOf(market.result), sell: { yes: sellYesPriceUsd, no: sellNoPriceUsd }, live, closesAt: market.closeTime };
}
