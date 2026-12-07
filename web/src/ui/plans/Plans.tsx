import Link from "next/link";
import { atCost, type Plan, PLANS } from "@/core/plans";
import { Building } from "./Building";
import styles from "./plans.module.css";

const ACROSS = [4, 6, 12];

const price = ({ usdAMonth }: Plan) => (usdAMonth === 0 ? "$0" : `$${usdAMonth} a month`);

/** The three plans, as houses with one lit window per minute. `inside` is the dashboard, where they have the free one already. */
export function Plans({ inside = false }: { inside?: boolean }) {
  return (
    <ul className={styles.plans} data-inside={inside}>
      {PLANS.map((plan, index) => (
        <li key={plan.name} className={styles.plan}>
          <Building minutes={plan.minutes} across={ACROSS[index]} />
          <div className={styles.head}>
            <h3>{plan.name}</h3>
            <p className={styles.price}>{price(plan)}</p>
          </div>
          <p className={styles.talk}>
            {plan.talk}
            <small>{plan.usdAMonth === 0 ? "Real warnings don’t use them" : `About $${atCost(plan)} of calls to India, at cost`}</small>
          </p>
          <ul className={styles.has}>
            {plan.has.map(({ what, planned }) => (
              <li key={what}>
                {what}
                {planned && <small>Planned</small>}
              </li>
            ))}
          </ul>
          {plan.usdAMonth > 0 ? <p className={styles.soon}>Not on sale yet</p> : inside ? <p className={styles.yours}>Your plan</p> : <Link className={styles.start} href="/app">Start for free</Link>}
        </li>
      ))}
    </ul>
  );
}
