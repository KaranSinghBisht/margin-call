"use client";

import type { PlayTrade, PositionFacts } from "@/core";
import { COVER_USD, COVER_WITHIN_PCT, payoutOf } from "@/core/bets/types";
import accountStyles from "../account/account.module.css";
import { dollars, percent, price, quantity, result } from "../format";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { placeBet, trade } from "./api";
import { coveredUsd, useBetting } from "./betting";
import type { Desk } from "./useDesk";
import styles from "./desk.module.css";

export function Positions({ desk }: { desk: Desk }) {
  const { view, apply } = desk;
  const { positions } = view.facts;
  const { busy, problem, run } = useTask();
  const cut = ({ symbol }: PositionFacts, bps: number) =>
    run(async () => {
      await apply(trade("site", { kind: "cut", symbol, bps }));
    });
  if (positions.length === 0) return <p className={styles.empty}>Nothing open. Use the ticket, or call and say “buy 10 SOL”.</p>;
  return (
    <>
      <table className={`figures ${accountStyles.table} ${styles.dense}`}>
        <thead>
          <tr>
            <th scope="col">Position</th>
            <th scope="col">Got in at</th>
            <th scope="col">Price now</th>
            <th scope="col">Liquidated at</th>
            <th scope="col">Profit</th>
            <th scope="col">Cover</th>
            <th scope="col">
              <span className="visually-hidden">Change</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {positions.map((position) => (
            <tr key={position.symbol}>
              <th scope="row">
                {quantity(position.size)} {position.symbol} <span>{position.side}</span>
              </th>
              <td data-label="Got in at">{price(position.entryPrice)}</td>
              <td data-label="Price now">{price(position.markPrice)}</td>
              <td data-label="Liquidated at">{position.liquidationPrice === null ? "Never" : `${price(position.liquidationPrice)} (${percent(position.distancePct ?? 0)})`}</td>
              <td data-label="Profit">{Math.abs(position.pnlUsd) < 0.5 ? "Even" : result(position.pnlUsd)}</td>
              <td data-label="Cover">
                <CoverCell desk={desk} position={position} />
              </td>
              <td className={styles.rowActions}>
                <button type="button" disabled={busy} onClick={() => cut(position, 5_000)} aria-label={`Cut ${position.symbol} in half`}>
                  Halve
                </button>
                <button type="button" disabled={busy} onClick={() => cut(position, 10_000)} aria-label={`Close ${position.symbol}`}>
                  Close
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Problem text={problem} />
    </>
  );
}

/** A bet on Jupiter that pays if the price keeps going the wrong way. Only offered once a position gets close. */
function CoverCell({ desk, position }: { desk: Desk; position: PositionFacts }) {
  const { busy, problem, send } = useBetting(desk);
  const covered = coveredUsd(desk.view, position);
  const cover = desk.view.cover.find(({ symbol }) => symbol === position.symbol);
  if (covered > 0) return <span className={styles.covered}>Pays {dollars(covered)}</span>;
  // Close enough, but no market fits, or Jupiter hasn't answered yet.
  const close = position.distancePct !== null && position.distancePct <= COVER_WITHIN_PCT;
  if (!cover) return <span className={styles.soft}>{close ? "None on offer now" : "Not close yet"}</span>;
  return (
    <span className={styles.cover}>
      <button type="button" disabled={busy || desk.view.betCashUsd < COVER_USD} onClick={() => void send(placeBet(cover.marketId, "yes", COVER_USD))} title={`Pays if ${cover.spoken}`} aria-label={`Cover your ${position.symbol} ${position.side} for ${dollars(COVER_USD)}. It pays if ${cover.spoken}.`}>
        Cover for {dollars(COVER_USD)}
      </button>
      <span>{problem ?? `pays ${dollars(payoutOf(COVER_USD, cover.price))}`}</span>
    </span>
  );
}

const BY: Record<PlayTrade["by"], string> = { site: "here", call: "by phone", guard: "by the guard", liquidation: "liquidated" };
const timeOf = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Who did what. Trades made by phone stand out, because that's the point. */
export function Trades({ trades }: { trades: PlayTrade[] }) {
  if (trades.length === 0) return <p className={styles.empty}>Every trade shows up here, with who made it: you, your voice, or the guard.</p>;
  return (
    <ul className={`figures ${styles.trades}`}>
      {trades.slice(0, 8).map((one) => (
        <li key={`${one.at} ${one.symbol} ${one.change}`} data-by={one.by}>
          <span>
            {one.change > 0 ? "Bought" : "Sold"} {quantity(Math.abs(one.change))} {one.symbol} at {price(one.price)}, <b>{BY[one.by]}</b>
          </span>
          <time dateTime={new Date(one.at).toISOString()}>{timeOf(one.at)}</time>
        </li>
      ))}
    </ul>
  );
}
