import type { DeskView } from "@/server/app/desk";
import { PLAY_ACT_LINE_PCT } from "@/core";
import { dollars, percent, price, result } from "../format";
import { CALL_LINE_PCT } from "./ringer";
import type { PriceTest } from "./usePriceTest";
import styles from "./workspace.module.css";

const about = (usd: number) => (Math.abs(usd) < 0.5 ? "Even" : result(usd));

function moodOf(distancePct: number | null | undefined, callLinePct: number): "calm" | "call" | "danger" {
  if (distancePct === null || distancePct === undefined || distancePct > callLinePct) return "calm";
  return distancePct > PLAY_ACT_LINE_PCT ? "call" : "danger";
}

/** The four things worth knowing before anything else. They follow the crash handle while it moves. */
export function Summary({ view, test: { facts, pct }, stale }: { view: DeskView; test: PriceTest; stale: boolean }) {
  const { equityUsd, pnlUsd, positions } = facts;
  const [nearest] = positions;
  const open = view.bets.filter((bet) => bet.status === "open");
  const worth = open.reduce((sum, bet) => sum + (bet.valueUsd ?? bet.costUsd), 0);
  return (
    <dl className={`notched ${styles.summary}`}>
      <div data-main>
        <dt>Your account</dt>
        <dd className="figures">{dollars(Math.max(0, equityUsd))}</dd>
        <dd>{stale ? "Our server isn’t answering, so this may be old" : pct === 0 ? "Play money at live prices" : `At prices ${Math.abs(pct)}% ${pct < 0 ? "lower" : "higher"}`}</dd>
      </div>
      <div>
        <dt>Open profit</dt>
        <dd className="figures">{positions.length ? about(pnlUsd) : "Nothing open"}</dd>
        <dd>{positions.length === 1 ? "On one position" : positions.length ? `Across ${positions.length} positions` : "Open a trade to start"}</dd>
      </div>
      <div data-mood={moodOf(nearest?.distancePct, CALL_LINE_PCT)}>
        <dt>Closest to liquidation</dt>
        <dd className="figures">{nearest ? (nearest.distancePct === null ? "Can’t be" : percent(nearest.distancePct)) : "Nothing"}</dd>
        <dd>{nearest?.liquidationPrice ? `${nearest.symbol} ${nearest.side}, at ${price(nearest.liquidationPrice)}` : `It calls you at ${CALL_LINE_PCT}%`}</dd>
      </div>
      <div>
        <dt>Bets</dt>
        <dd className="figures">{open.length ? dollars(worth) : "None"}</dd>
        <dd>{dollars(view.betCashUsd)} left to bet with</dd>
      </div>
    </dl>
  );
}
