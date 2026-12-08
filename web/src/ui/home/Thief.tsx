"use client";

import { useMemo, useState } from "react";
import { type Attack, vaultScene } from "../flyover/scenes";
import { World } from "../flyover/World";
import { ACCOUNT } from "../night/replay";
import { ATTEMPTS } from "./attempts";
import styles from "./thief.module.css";

/** A small SOL long of our own, after key 1 on the phone: from 0.37 to 0.18. */
const FIRST_CUT = "https://explorer.solana.com/tx/9EkAo4yXZVm1pGnLSpNpppAfV2V3D3gfuEFeqrrHUDEt6Axz8qxLZwZnBMV4SYJD2R5mrWcfsAuFJhCgNQz9WqW";

interface Tried extends Attack {
  index: number;
}

/** The security model, as something to attack. */
export function Thief() {
  const [tried, setTried] = useState<Tried | null>(null);
  const attempt = tried && ATTEMPTS[tried.index];
  const scene = useMemo(() => vaultScene(tried ?? { outcome: "idle", at: 0 }), [tried]);
  const attack = (index: number, at: number) => setTried({ index, outcome: ATTEMPTS[index].works ? "works" : "refused", at });
  return (
    <section className={styles.thief}>
      <div>
        <h2 className={`voice ${styles.title}`}>You stole our trading key. Now rob this account.</h2>
        <ul className={styles.attempts}>
          {ATTEMPTS.map(({ name }, index) => (
            <li key={name}>
              <button type="button" aria-pressed={tried?.index === index} onClick={({ timeStamp }) => attack(index, timeStamp / 1000)}>
                {name}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.vault} data-outcome={tried?.outcome ?? "idle"}>
        <World scene={scene} className={styles.stack} />
        <div className={styles.verdict} role="status">
          <h3>{attempt ? attempt.verdict : `${ACCOUNT.size} SOL, guarded by a program on Solana.`}</h3>
          <p>{attempt ? attempt.why : "Each cube is one SOL. Pick something to try."}</p>
          {attempt && (
            <p className={styles.test}>
              Tried for real in <code>{attempt.test}</code>
            </p>
          )}
        </div>
      </div>
      <div className={styles.small}>
        <p>
          <b>How it works.</b> A Phoenix account has an owner and one trade-only key. You give that key to the program, not to our server, and you can take it
          back at any time. It can’t withdraw, and it can’t open anything. On December 8, in a demonstration, it <a href={FIRST_CUT}>cut its first real position</a>.
        </p>
        <p>
          <b>What a thief could still do.</b> Shrink a position that’s inside your line, at a price within your limit, and keep putting off the automatic cut. If
          you allow cuts at any time, shrink any position.
        </p>
        <p>
          <b>What you’d have to trust us with.</b> Until we lock the program, we can still change its code.
        </p>
      </div>
    </section>
  );
}
