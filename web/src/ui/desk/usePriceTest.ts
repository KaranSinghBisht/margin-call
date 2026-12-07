import { useEffect, useMemo, useRef, useState } from "react";
import type { AccountFacts } from "@/core";
import { useTask } from "../phone/useTask";
import { movePrices } from "./api";
import { imagine } from "./risk";
import type { Desk } from "./useDesk";

const SETTLE_MS = 350;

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
