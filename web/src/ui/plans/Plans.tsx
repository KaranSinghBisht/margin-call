import Link from "next/link";
import { type Plan, PLANS } from "@/core/plans";
import { Building } from "./Building";
import styles from "./plans.module.css";

const ACROSS = [4, 6, 12];

/** A tick made of big pixels. */
const Tick = () => (
  <svg className={styles.tick} viewBox="0 0 7 6" width={14} height={12} shapeRendering="crispEdges" aria-hidden focusable="false">
    <path d="M0 2h1v2h-1zM1 3h1v2h-1zM2 4h1v2h-1zM3 3h1v2h-1zM4 2h1v2h-1zM5 1h1v2h-1zM6 0h1v2h-1z" />
  </svg>
);

function Button({ plan, inside }: { plan: Plan; inside: boolean }) {
  if (plan.usdAMonth > 0) return <p className={styles.soon}>Coming soon</p>;
  if (inside) return <p className={styles.yours}>Your plan</p>;
  return (
    <Link className={styles.start} href="/app">
      Start for free
    </Link>
  );
}

function Card({ plan, across, inside }: { plan: Plan; across: number; inside: boolean }) {
  return (
    <li className={`notched ${styles.card}`}>
      <div className={styles.street}>
        <Building minutes={plan.minutes} across={across} />
      </div>
      <div className={styles.head}>
        <h3>{plan.name}</h3>
        <p className={styles.for}>{plan.for}</p>
        <p className={styles.price}>
          <b>${plan.usdAMonth}</b> {plan.usdAMonth > 0 && "a month"}
        </p>
      </div>
      <Button plan={plan} inside={inside} />
      <ul className={styles.has}>
        <li className={styles.talk}>
          <Tick />
          {plan.talk}
        </li>
        {plan.has.map(({ what, planned }) => (
          <li key={what} data-planned={planned}>
            <Tick />
            <span>
              {what} {planned && <small>Planned</small>}
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

/** The three plans, each with a house that has one lit window per minute. `inside` is the dashboard, where they have the free one already. */
export function Plans({ inside = false }: { inside?: boolean }) {
  return (
    <ul className={styles.plans} data-inside={inside}>
      {PLANS.map((plan, index) => (
        <Card key={plan.name} plan={plan} across={ACROSS[index]} inside={inside} />
      ))}
    </ul>
  );
}
