"use client";

import { cityScene } from "../flyover/scenes";
import { World } from "../flyover/World";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { trade } from "./api";
import { Hills } from "./Hills";
import type { Desk } from "./useDesk";
import type { PriceTest } from "./usePriceTest";
import styles from "./stage.module.css";

const LOWEST = -30;
const HIGHEST = 15;

/** Every position as a hill above its liquidation, and the handle that makes them sink. */
export function Stage({ desk, test }: { desk: Desk; test: PriceTest }) {
  const { positions } = test.facts;
  return (
    <section className={`notched ${styles.stage}`} aria-label="How far your positions are from liquidation">
      {positions.length > 0 ? <Hills positions={positions} /> : <World scene={cityScene} className={styles.quiet} />}
      {positions.length > 0 ? <Crash test={test} /> : <FirstTrade desk={desk} />}
    </section>
  );
}

function Crash({ test: { pct, move, problem } }: { test: PriceTest }) {
  const words = pct === 0 ? "Prices are live" : `Every price ${Math.abs(pct)}% ${pct < 0 ? "lower" : "higher"}`;
  return (
    <div className={styles.test}>
      <label htmlFor="price-test">Crash the market, for you only</label>
      <input id="price-test" type="range" min={LOWEST} max={HIGHEST} step={0.5} value={pct} aria-valuetext={words} onChange={(event) => move(Number(event.target.value))} />
      <p className="figures">
        {words}
        {pct !== 0 && (
          <button type="button" onClick={() => move(0, true)}>
            Back to live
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
  if (equityUsd < 10) {
    return (
      <p className={styles.first}>
        This account is empty. <a href="#account">Start again with $1,000</a>
      </p>
    );
  }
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
