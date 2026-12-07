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
  const wanted = useRef<number | null>(null);
  const saving = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pct = dragged ?? view.pretendPct;
  const facts = useMemo(() => imagine(view, pct), [view, pct]);

  /** One at a time, and always the newest. Two at once could arrive in the wrong order, and the older one would stay. */
  async function save(): Promise<void> {
    saving.current = true;
    try {
      for (let next = wanted.current; next !== null; next = wanted.current) {
        wanted.current = null;
        const saved = next;
        await apply(movePrices(saved));
        // They may have moved on meanwhile.
        setDragged((shown) => (shown === saved ? null : shown));
      }
    } catch (error) {
      setDragged(null);
      throw error;
    } finally {
      saving.current = false;
    }
  }

  const move = (next: number, now = false) => {
    setDragged(next);
    clearTimeout(timer.current);
    const settle = () => {
      wanted.current = next;
      if (!saving.current) void run(save);
    };
    timer.current = setTimeout(settle, now ? 0 : SETTLE_MS);
  };
  return { pct, facts, problem, move };
}
