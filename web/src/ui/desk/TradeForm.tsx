"use client";

import { type FormEvent, useState } from "react";
import { mostToAdd, outlook, type Quote, type Side } from "@/core";
import { dollars, percent, price, quantity } from "../format";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { trade } from "./api";
import { firstStake } from "./risk";
import type { Desk } from "./useDesk";
import styles from "./desk.module.css";

const SIDES: readonly Side[] = ["long", "short"];
const floorTo = (size: number, decimals: number) => Math.floor(size * 10 ** decimals + 1e-6) / 10 ** decimals;

/** Opens a position, or adds to one. Says what it would lead to before anything happens. */
export function TradeForm({ desk: { view, apply }, onTraded }: { desk: Desk; onTraded: () => void }) {
  const { facts } = view;
  const { markets = [] } = facts;
  const [symbol, setSymbol] = useState("SOL");
  const [side, setSide] = useState<Side>("long");
  const [typed, setTyped] = useState<string | null>(null);
  const stake = typed ?? String(firstStake(facts));
  const [times, setTimes] = useState(5);
  const { busy, problem, run } = useTask();
  const quote = markets.find((market) => market.symbol === symbol) ?? markets[0];
  if (!quote) return <p>Phoenix’s prices aren’t loading. They’ll be back by themselves.</p>;

  const leverage = Math.min(times, quote.maxLeverage);
  const size = floorTo((Number(stake) * leverage) / quote.price, quote.decimals) || 0;
  const opposite = facts.positions.find((position) => position.symbol === quote.symbol && position.side !== side);
  const most = mostToAdd(facts, quote);
  const reason = opposite ? `You’re ${opposite.side} ${quote.symbol}. Close that first.` : size <= 0 ? "Write how much you want to put in." : size > most ? `Your account can carry ${quantity(most)} ${quote.symbol} more at most.` : null;
  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await apply(trade("site", { kind: "add", symbol: quote.symbol, side, size, price: quote.price }));
      setTyped(null);
      onTraded();
    });
  };
  return (
    <form className={styles.trade} onSubmit={send}>
      <label>
        Market
        <select value={quote.symbol} onChange={(event) => setSymbol(event.target.value)}>
          {markets.map((market) => (
            <option key={market.symbol} value={market.symbol}>
              {market.symbol} at {price(market.price)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className={styles.sides}>
        <legend>Direction</legend>
        {SIDES.map((one) => (
          <label key={one}>
            <input type="radio" name="side" checked={side === one} onChange={() => setSide(one)} />
            {one === "long" ? "Long" : "Short"}
          </label>
        ))}
      </fieldset>
      <label>
        Put in, dollars
        <input className="figures" inputMode="decimal" value={stake} maxLength={9} onChange={(event) => setTyped(event.target.value.replace(/[^\d.]/g, ""))} />
      </label>
      <label>
        Leverage, {leverage}×
        <input type="range" min={1} max={quote.maxLeverage} step={1} value={leverage} onChange={(event) => setTimes(Number(event.target.value))} />
      </label>
      <p className={`figures ${styles.preview}`}>{reason ?? <Preview facts={facts} quote={quote} side={side} size={size} />}</p>
      <button type="submit" className={styles.main} disabled={busy || reason !== null}>
        {side === "long" ? "Buy" : "Short"} {quantity(size)} {quote.symbol}
      </button>
      <Problem text={problem} />
    </form>
  );
}

function Preview({ facts, quote, side, size }: { facts: Desk["view"]["facts"]; quote: Quote; side: Side; size: number }) {
  const { liquidationPrice, distancePct } = outlook(facts, quote, side, size);
  const worth = `Worth ${dollars(size * quote.price)}.`;
  if (liquidationPrice === null || distancePct === null) return <>{worth} Too small to get liquidated.</>;
  return (
    <>
      {worth} Liquidated at {price(liquidationPrice)}, {percent(distancePct)} away.
    </>
  );
}
