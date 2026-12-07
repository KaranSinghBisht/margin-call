import { ACCOUNT } from "../night/replay";
import { percent } from "../format";
import styles from "./home.module.css";

const CAN = [
  "Cut or close a position that has reached your first line",
  "Make the cut you chose in advance once it reaches your second line, unless you said hold",
  "Cut at other times, only if you switch that on",
];
const CANNOT = [
  "Withdraw or deposit anything",
  "Open a position, add to one or flip it",
  "Trade at a worse price than your limit",
  "Change your settings, or stop you taking the key back",
];

export function Limits() {
  return (
    <section className={styles.section}>
      <div className={styles.columns}>
        <h2 className={`voice ${styles.title}`}>It can only make your position smaller.</h2>
        <div className={styles.prose}>
          <p>
            A Phoenix account has an owner and one trade-only key. You give that key to a program on Solana, not to us, and you can take it
            back at any time. Until we lock that program we can still change its code, so that much you&rsquo;d have to trust us with.
          </p>
          <p>
            The program reads your position and Phoenix&rsquo;s price itself, then signs one order that can only reduce. If you wouldn&rsquo;t
            end up with a smaller position, the whole transaction fails.
          </p>
        </div>
      </div>
      <div className={styles.rules}>
        <div>
          <h3>It can</h3>
          <ul>
            {CAN.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>It can&rsquo;t</h3>
          <ul>
            {CANNOT.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>If our trading key were stolen</h3>
          <p>
            A thief could shrink a position once it&rsquo;s inside your first line ({percent(ACCOUNT.callLineBps / 100, 0)} unless you change it), at a
            price within your limit, and keep putting off the automatic cut. If you allow cuts at any time, they could shrink any position. They couldn&rsquo;t take money
            out, open anything or flip you.
          </p>
        </div>
      </div>
    </section>
  );
}
