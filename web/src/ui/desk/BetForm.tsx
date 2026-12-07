"use client";

import { type FormEvent, useState } from "react";
import { payoutOf } from "@/core/bets/types";
import { dollars } from "../format";
import { Problem } from "../phone/Problem";
import { placeBet } from "./api";
import { capital, cents, useBetting } from "./betting";
import type { Desk } from "./useDesk";
import styles from "./desk.module.css";

const SIDES = ["yes", "no"] as const;

/** A play bet on a price level, at what Jupiter's market charges. Says what it pays before anything happens. */
export function BetForm({ desk, onPlaced }: { desk: Desk; onPlaced: () => void }) {
  const { view } = desk;
  const { busy, problem, send } = useBetting(desk);
  const [chosen, setChosen] = useState("");
  const [side, setSide] = useState<(typeof SIDES)[number]>("yes");
  const [stake, setStake] = useState("10");
  const market = view.ladder.find(({ marketId }) => marketId === chosen) ?? view.ladder[0];
  if (!market) return <p className={styles.empty}>Jupiter’s price markets are loading. They show up here in a moment.</p>;
  const cost = side === "yes" ? market.buyYes : market.buyNo;
  const usd = Number(stake);
  const reason = !(usd >= 1) ? "Bets start at $1." : usd > view.betCashUsd ? `You have ${dollars(view.betCashUsd)} left to bet with.` : null;
  const place = (event: FormEvent) => {
    event.preventDefault();
    void send(placeBet(market.marketId, side, usd), onPlaced);
  };
  return (
    <form className={styles.trade} onSubmit={place}>
      <label>
        What happens
        <select value={market.marketId} onChange={(event) => setChosen(event.target.value)}>
          {view.ladder.map((one) => (
            <option key={one.marketId} value={one.marketId}>
              {capital(one.spoken)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className={styles.sides}>
        <legend>Your bet</legend>
        {SIDES.map((one) => (
          <label key={one}>
            <input type="radio" name="bet-side" checked={side === one} onChange={() => setSide(one)} />
            {one === "yes" ? `Yes ${cents(market.buyYes)}` : `No ${cents(market.buyNo)}`}
          </label>
        ))}
      </fieldset>
      <label>
        Put in, dollars
        <input className="figures" inputMode="decimal" value={stake} maxLength={6} onChange={(event) => setStake(event.target.value.replace(/[^\d.]/g, ""))} />
      </label>
      <p className={`figures ${styles.preview}`}>{reason ?? `Pays ${dollars(payoutOf(usd, cost))} if you’re right. ${view.pretendPct ? "Priced as if this crash were real." : `Traders give “yes” about ${Math.round(market.buyYes * 100)}%.`}`}</p>
      <button type="submit" className={styles.main} disabled={busy || reason !== null}>
        Bet {reason ? "" : dollars(usd)} on {side}
      </button>
      <Problem text={problem} />
    </form>
  );
}
