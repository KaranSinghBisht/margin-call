import { useEffect, useMemo, useRef, useState } from "react";
import { type AccountFacts, playFacts } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { useTask } from "../phone/useTask";
import { movePrices } from "./api";
import type { Desk } from "./useDesk";

const SETTLE_MS = 350;

/** The account as it would be if prices moved by this much, without asking the server. */
function imagine({ facts, pretendPct }: DeskView, pct: number): AccountFacts {
  if (pct === pretendPct) return facts;
  const real = (facts.markets ?? []).map((quote) => ({ ...quote, price: quote.price / (1 + pretendPct / 100) }));
  const positions = Object.fromEntries(facts.positions.map(({ symbol, side, size, entryPrice }) => [symbol, { size: side === "long" ? size : -size, entry: entryPrice }]));
  return playFacts({ cashUsd: facts.collateralUsd, positions, trades: [], pretendPct: pct, holdUntil: 0 }, real, facts.wallet, facts.asOf);
}

export interface PriceTest {
  /** How far every price is moved, in percent. 0 is the real market. */
  pct: number;
  /** The account at those prices, also while the handle is still moving. */
  facts: AccountFacts;
  problem: string | null;
  move: (pct: number, now?: boolean) => void;
}

/** Moves the prices of this account only. Saved a moment after the handle comes to rest. */
export function usePriceTest({ view, apply }: Desk): PriceTest {
  const [dragged, setDragged] = useState<number | null>(null);
  const { problem, run } = useTask();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pct = dragged ?? view.pretendPct;
  const facts = useMemo(() => imagine(view, pct), [view, pct]);
  const move = (next: number, now = false) => {
    setDragged(next);
    clearTimeout(timer.current);
    const save = () => void run(async () => void (await apply(movePrices(next)))).finally(() => setDragged(null));
    timer.current = setTimeout(save, now ? 0 : SETTLE_MS);
  };
  return { pct, facts, problem, move };
}
