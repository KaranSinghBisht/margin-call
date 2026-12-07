"use client";

import type { BetFacts } from "@/core/bets/types";
import accountStyles from "../account/account.module.css";
import { dollars } from "../format";
import { Problem } from "../phone/Problem";
import { sellBet } from "./api";
import { capital, useBetting } from "./betting";
import type { Desk } from "./useDesk";
import styles from "./desk.module.css";

/** Bets are small, so cents count: $24.59, +$1.20, −$0.41. */
const usd = (value: number) => `$${value.toFixed(2)}`;
const change = (value: number) => `${value < 0 ? "−" : "+"}${usd(Math.abs(value))}`;

/** Play bets, and under them the real ones of a signed-in wallet, which we can see but never touch. */
export function Bets({ desk }: { desk: Desk }) {
  const { bets, realBets, worldClosed } = desk.view;
  const { busy, problem, send } = useBetting(desk);
  return (
    <>
      {bets.length > 0 ? (
        <BetTable bets={bets} busy={busy} onSell={(id) => void send(sellBet(id))} />
      ) : (
        <p className={styles.empty}>No play bets yet. Place one with the ticket, or hold a position when it calls and it offers you cover.</p>
      )}
      <Problem text={problem} />
      {realBets && realBets.length > 0 && (
        <>
          <h3 className={styles.heading}>Your real bets</h3>
          <BetTable bets={realBets} real />
        </>
      )}
      {worldClosed && <p className={styles.empty}>World isn’t available where you are, so its bets and odds are left out.</p>}
    </>
  );
}

function worthOf({ status, payoutUsd, valueUsd, unpriced }: BetFacts): string {
  if (status === "won") return `Won ${dollars(payoutUsd)}`;
  if (status === "lost") return "Lost";
  if (valueUsd !== null) return usd(valueUsd);
  return unpriced ? "Price not in yet" : "Waiting for the result";
}

function BetTable({ bets, real, busy, onSell }: { bets: BetFacts[]; real?: boolean; busy?: boolean; onSell?: (id: string) => void }) {
  return (
    <table className={`figures ${accountStyles.table} ${styles.dense}`}>
      <thead>
        <tr>
          <th scope="col">Bet</th>
          <th scope="col">Paid</th>
          <th scope="col">Worth now</th>
          <th scope="col">Profit</th>
          <th scope="col">Pays if right</th>
          <th scope="col">
            <span className="visually-hidden">Change</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {bets.map((bet) => (
          <tr key={bet.id}>
            <th scope="row">
              {capital(bet.spoken)}
              {real && <span>On {bet.venue ?? "Jupiter"}</span>}
              {bet.live && <span>Happening now</span>}
            </th>
            <td data-label="Paid">{bet.costUsd > 0 ? usd(bet.costUsd) : ""}</td>
            <td data-label="Worth now">{worthOf(bet)}</td>
            <td data-label="Profit">{bet.pnlUsd === null ? "" : change(bet.pnlUsd)}</td>
            <td data-label="Pays if right">{bet.status === "open" ? dollars(bet.payoutUsd) : ""}</td>
            <td className={styles.rowActions}>
              {onSell && bet.status === "open" && bet.valueUsd !== null && (
                <button type="button" disabled={busy} onClick={() => onSell(bet.id)} aria-label={`Sell your bet on ${bet.spoken}`}>
                  Sell
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
