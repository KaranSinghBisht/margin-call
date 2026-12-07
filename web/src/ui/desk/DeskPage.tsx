"use client";

import { useCallback, useEffect, useState } from "react";
import type { DeskView } from "@/server/app/desk";
import { phone } from "../call/phone-audio";
import { cityScene } from "../flyover/scenes";
import { World } from "../flyover/World";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { Footer } from "../shell/Footer";
import { Header } from "../shell/Header";
import { enterAsGuest, readDesk, readSession, type SessionView } from "./api";
import { WaysIn } from "./WaysIn";
import { Workspace } from "./Workspace";
import styles from "./desk.module.css";
import stageStyles from "./stage.module.css";

type Reading = { state: "loading" | "down" } | { state: "out"; session: SessionView } | { state: "in"; session: SessionView; view: DeskView; visit: number };

async function read(): Promise<Reading> {
  const session = await readSession();
  return session.kind ? { state: "in", session, view: await readDesk(), visit: Date.now() } : { state: "out", session };
}

export function DeskPage() {
  const [reading, setReading] = useState<Reading>({ state: "loading" });
  const refresh = useCallback(async () => setReading(await read()), []);
  useEffect(() => {
    let gone = false;
    read().then(
      (next) => !gone && setReading(next),
      () => !gone && setReading({ state: "down" }),
    );
    return () => {
      gone = true;
    };
  }, []);

  if (reading.state === "in") return <Workspace key={reading.visit} first={reading.view} session={reading.session} refresh={refresh} />;
  return (
    <>
      <main className={stageStyles.top}>
        <Header />
        {reading.state === "out" ? <Door session={reading.session} onIn={refresh} /> : <p className={styles.waiting}>{reading.state === "down" ? "Our server isn’t answering. Reload the page in a minute." : ""}</p>}
      </main>
      {reading.state === "out" && <Footer />}
    </>
  );
}

/** Nobody has to sign up to try it. */
function Door({ session, onIn }: { session: SessionView; onIn: () => Promise<void> }) {
  const { busy, problem, run } = useTask();
  const look = () =>
    run(async () => {
      phone.open();
      await enterAsGuest();
      await onIn();
    });
  return (
    <div className={styles.door}>
      <div className={styles.offer}>
        <h1 className="voice">Trade with play money. It calls when it goes wrong.</h1>
        <p>You get $1,000 of play money at Phoenix’s live prices, and $200 more for bets on Jupiter’s markets. Buy something, crash the market, and pick up.</p>
        {session.ready ? (
          <>
            <button type="button" className={styles.start} onClick={look} disabled={busy}>
              Start with $1,000
            </button>
            <Problem text={problem} />
            <p>Or sign in, to keep your account and connect your phone:</p>
            <WaysIn google={session.google} onIn={onIn} />
          </>
        ) : (
          <p>Accounts aren’t switched on here yet.</p>
        )}
      </div>
      <World scene={cityScene} className={styles.city} />
    </div>
  );
}
