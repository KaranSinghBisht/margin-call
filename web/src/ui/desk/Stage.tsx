"use client";

import { cityScene } from "../flyover/scenes";
import { World } from "../flyover/World";
import { dollars } from "../format";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { movePrices, trade } from "./api";
import { Hills } from "./Hills";
import { CALL_LINE_PCT } from "./ringer";
import { canSink, enoughToSink, firstStake, HIGHEST, LOWEST } from "./risk";
import type { Desk } from "./useDesk";
import type { PriceTest } from "./usePriceTest";
import styles from "./stage.module.css";

/** Every position as a hill above its liquidation, and the handle that makes them sink. */
export function Stage({ desk, test }: { desk: Desk; test: PriceTest }) {
  const { positions } = test.facts;
  return (
    <section className={`notched ${styles.stage}`} aria-label="How far your positions are from liquidation">
      {positions.length > 0 ? <Hills positions={positions} /> : <World scene={cityScene} className={styles.quiet} />}
      {positions.length > 0 ? <Crash desk={desk} test={test} /> : <FirstTrade desk={desk} />}
    </section>
  );
}

function Crash({ desk, test: { pct, move, problem } }: { desk: Desk; test: PriceTest }) {
  const words = pct === 0 ? "Prices are live" : `Every price ${Math.abs(pct)}% ${pct < 0 ? "lower" : "higher"}`;
  return (
    <div className={styles.test}>
      {!canSink(desk.view, CALL_LINE_PCT) && <TooSafe desk={desk} />}
      <label htmlFor="price-test">Crash the market, for you only</label>
      <input id="price-test" type="range" min={LOWEST} max={HIGHEST} step={0.5} value={pct} aria-valuetext={words} onChange={(event) => move(Number(event.target.value))} />
      <p className="figures">
        <span>{words}</span>
        {/* Always there, so that the slider doesn't change its size under your hand. */}
        <button type="button" data-idle={pct === 0} onClick={() => move(0, true)}>
          Back to live
        </button>
      </p>
      <Problem text={problem} />
    </div>
  );
}

/** A small position with the whole account behind it. Without this, the slider looks broken. */
function TooSafe({ desk: { apply } }: { desk: Desk }) {
  const { busy, problem, run } = useTask();
  const grow = () =>
    run(async () => {
      // From live prices, or the slider might not have enough left to give.
      const { desk } = await apply(movePrices(0));
      const more = enoughToSink(desk.facts);
      if (more) await apply(trade("site", { kind: "add", ...more }));
    });
  return (
    <div className={styles.safe}>
      <p>Too small to get liquidated, so no crash can sink it.</p>
      <button type="button" disabled={busy} onClick={grow}>
        Make it bigger
      </button>
      <Problem text={problem} />
    </div>
  );
}

const STARTERS = [
  { symbol: "SOL", side: "long", times: 5, words: "in SOL at 5×" },
  { symbol: "BTC", side: "long", times: 12, words: "in bitcoin at 12×" },
  { symbol: "ETH", side: "short", times: 5, words: "against ether at 5×" },
] as const;

/** One tap to something worth watching. */
function FirstTrade({ desk: { view, apply } }: { desk: Desk }) {
  const { busy, problem, run } = useTask();
  const { equityUsd, markets = [] } = view.facts;
  const stake = firstStake(view.facts);
  const start = ({ symbol, side, times }: (typeof STARTERS)[number]) =>
    run(async () => {
      const quote = markets.find((market) => market.symbol === symbol);
      if (quote) await apply(trade("site", { kind: "add", symbol, side, price: quote.price, size: (stake * times) / quote.price }));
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
          <button key={starter.symbol} type="button" disabled={busy} onClick={() => start(starter)}>
            Put {dollars(stake)} {starter.words}
          </button>
        ))}
      </div>
      <Problem text={problem} />
    </div>
  );
}
