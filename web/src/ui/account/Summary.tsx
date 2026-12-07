import type { AccountFacts } from "@/core";
import { calendarDay, clockTime, dollars } from "../format";
import styles from "./account.module.css";

const shorten = (wallet: string) => `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;

export function Summary({ facts, stale }: { facts: AccountFacts; stale: boolean }) {
  const practice = facts.source === "replay";
  return (
    <div className={styles.summary}>
      <h2 className={styles.owner}>{practice ? `The practice account, ${clockTime(facts.asOf)} on ${calendarDay(facts.asOf)}` : `Wallet ${shorten(facts.wallet)}`}</h2>
      <p>
        Worth <b className="figures">{dollars(facts.equityUsd)}</b>.{" "}
        {facts.positions.length > 0 && (
          <>
            Open positions are {facts.pnlUsd < 0 ? "down" : "up"} <b className="figures">{dollars(Math.abs(facts.pnlUsd))}</b>.{" "}
          </>
        )}
        {practice ? "The prices are real, the account is made up." : stale ? "Phoenix isn’t answering, so these numbers may be a little old." : "Updates every 15 seconds."}
      </p>
    </div>
  );
}
