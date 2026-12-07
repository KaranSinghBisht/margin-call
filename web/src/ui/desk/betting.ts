import type { PositionFacts } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { ApiProblem } from "../phone/api";
import { useTask } from "../phone/useTask";
import type { Changed } from "./api";
import type { Desk } from "./useDesk";

export const cents = (value: number) => `${Math.round(value * 100)}¢`;
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Sends a bet or a sale, and says so if the market moved away in the meantime. */
export function useBetting({ apply }: Desk) {
  const { busy, problem, run } = useTask();
  const send = (work: Promise<Changed>, onDone?: () => void) =>
    run(async () => {
      if ((await apply(work)).problem) throw new ApiProblem("bet-failed");
      onDone?.();
    });
  return { busy, problem, send };
}

/** What open bets pay if the price goes the wrong way for a position, whichever level they're on. */
export function coveredUsd({ bets, ladder }: DeskView, { symbol, side }: PositionFacts): number {
  const covers = (marketId: string) => ladder.some((quote) => quote.marketId === marketId && quote.symbol === symbol && quote.down === (side === "long"));
  return bets.reduce((sum, bet) => (bet.status === "open" && bet.side === "yes" && covers(bet.marketId) ? sum + bet.payoutUsd : sum), 0);
}
