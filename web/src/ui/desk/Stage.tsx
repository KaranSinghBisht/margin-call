"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type AccountFacts, playFacts } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { dollars, result } from "../format";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { movePrices, trade } from "./api";
import { Hills } from "./Hills";
import type { Desk } from "./useDesk";
import styles from "./stage.module.css";

const SETTLE_MS = 350;
const LOWEST = -30;
const HIGHEST = 15;

/** The account as it would be if prices moved by this much, without asking the server. */
function imagine({ facts, pretendPct }: DeskView, pct: number): AccountFacts {
  if (pct === pretendPct) return facts;
  const real = (facts.markets ?? []).map((quote) => ({ ...quote, price: quote.price / (1 + pretendPct / 100) }));
  const positions = Object.fromEntries(facts.positions.map(({ symbol, side, size, entryPrice }) => [symbol, { size: side === "long" ? size : -size, entry: entryPrice }]));
  return playFacts({ cashUsd: facts.collateralUsd, positions, trades: [], pretendPct: pct, holdUntil: 0 }, real, facts.wallet, facts.asOf);
}

/** What the account is worth, the hills, and the handle that makes them sink. */
export function Stage({ desk }: { desk: Desk }) {
  const { view, apply, stale } = desk;
  const [dragged, setDragged] = useState<number | null>(null);
  const pct = dragged ?? view.pretendPct;
  const facts = useMemo(() => imagine(view, pct), [view, pct]);
  const open = facts.positions.length > 0;
  return (
    <div className={styles.stage}>
      <div className={styles.worth}>
        <p className={`voice figures ${styles.sum}`}>{dollars(Math.max(0, facts.equityUsd))}</p>
        <p>
          {open && (Math.abs(facts.pnlUsd) < 0.5 ? "Open positions are about even. " : `${result(facts.pnlUsd)} on open positions. `)}Play money at {pct === 0 ? "Phoenix’s live prices" : "test prices"}.{stale && " Our server isn’t answering, so this may be old."}
        </p>
      </div>
      <Hills positions={facts.positions} />
      {open ? <PriceTest pct={pct} saved={view.pretendPct} onDrag={setDragged} save={(next) => apply(movePrices(next))} /> : <FirstTrade desk={desk} />}
    </div>
  );
}

interface TestProps {
  pct: number;
  saved: number;
  onDrag: (pct: number | null) => void;
  save: (pct: number) => Promise<unknown>;
}

/** Moves the prices of this account only. Saved a moment after the handle comes to rest. */
function PriceTest({ pct, saved, onDrag, save }: TestProps) {
  const { problem, run } = useTask();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const move = (next: number, wait = SETTLE_MS) => {
    onDrag(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void run(async () => {
        await save(next);
      }).finally(() => onDrag(null));
    }, wait);
  };
  const words = pct === 0 ? "Prices are live" : `Every price ${Math.abs(pct)}% ${pct < 0 ? "lower" : "higher"}`;
  return (
    <div className={styles.test}>
      <label htmlFor="price-test">Drag to crash the market, for you only</label>
      <input id="price-test" type="range" min={LOWEST} max={HIGHEST} step={0.5} value={pct} aria-valuetext={words} onChange={(event) => move(Number(event.target.value))} />
      <p className="figures">
        {words}
        {(pct !== 0 || saved !== 0) && (
          <button type="button" onClick={() => move(0, 0)}>
            Back to live prices
          </button>
        )}
      </p>
      <Problem text={problem} />
    </div>
  );
}

const STARTERS = [
  { symbol: "SOL", side: "long", times: 5, label: "Go long SOL at 5×" },
  { symbol: "BTC", side: "long", times: 12, label: "Go long bitcoin at 12×" },
  { symbol: "ETH", side: "short", times: 5, label: "Short ether at 5×" },
] as const;

/** One tap to something worth watching. */
function FirstTrade({ desk: { view, apply } }: { desk: Desk }) {
  const { busy, problem, run } = useTask();
  const { equityUsd, markets = [] } = view.facts;
  const start = ({ symbol, side, times }: (typeof STARTERS)[number]) =>
    run(async () => {
      const quote = markets.find((market) => market.symbol === symbol);
      if (quote) await apply(trade("site", { kind: "add", symbol, side, price: quote.price, size: (equityUsd * 0.8 * times) / quote.price }));
    });
  if (equityUsd < 10) return <p className={styles.first}>This account is empty. Start again with $1,000 further down.</p>;
  return (
    <div className={styles.first}>
      <p>Nothing is open yet. Start with one of these, or call and say “buy 10 SOL”.</p>
      <div>
        {STARTERS.map((starter) => (
          <button key={starter.label} type="button" disabled={busy} onClick={() => start(starter)}>
            {starter.label}
          </button>
        ))}
      </div>
      <Problem text={problem} />
    </div>
  );
}
