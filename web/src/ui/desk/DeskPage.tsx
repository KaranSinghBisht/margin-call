"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { DeskView } from "@/server/app/desk";
import { phone } from "../call/phone-audio";
import { cityScene } from "../flyover/scenes";
import { World } from "../flyover/World";
import { GuardPanel } from "../phone/GuardPanel";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { Header } from "../shell/Header";
import { Alerts } from "./Alerts";
import { Bets } from "./Bets";
import { enterAsGuest, readDesk, readSession, type SessionView } from "./api";
import { PhonePanel } from "./PhonePanel";
import { PhoneSection } from "./PhoneSection";
import { Positions, Trades } from "./Positions";
import { CALL_LINE_PCT } from "./ringer";
import { Stage } from "./Stage";
import { TradeForm } from "./TradeForm";
import { useDesk } from "./useDesk";
import { useLine } from "./useLine";
import { WaysIn } from "./WaysIn";
import { YourData } from "./YourData";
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

  if (reading.state === "in") return <Dashboard key={reading.visit} first={reading.view} session={reading.session} refresh={refresh} />;
  return (
    <div className={stageStyles.top}>
      <Header />
      {reading.state === "out" ? <Door session={reading.session} onIn={refresh} /> : <p className={styles.waiting}>{reading.state === "down" ? "Our server isn’t answering. Reload the page in a minute." : ""}</p>}
    </div>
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

function Dashboard({ first, session, refresh }: { first: DeskView; session: SessionView; refresh: () => Promise<void> }) {
  const desk = useDesk(first);
  const line = useLine(desk);
  const { view } = desk;
  return (
    <>
      {/* Browsers only allow sound after a touch, and the page has to be able to ring later. */}
      <div className={stageStyles.top} onPointerDown={() => phone.open()}>
        <Header />
        <div className={stageStyles.scene}>
          <Stage desk={desk} />
          <PhonePanel view={view} line={line} />
        </div>
      </div>
      <div className={styles.desk} onPointerDown={() => phone.open()}>
        <section className={styles.wide}>
          <h2>Positions</h2>
          <Positions desk={desk} />
        </section>
        <section className={styles.wide}>
          <h2>Bets</h2>
          <Bets desk={desk} />
        </section>
        <section>
          <h2>Trade</h2>
          <TradeForm desk={desk} />
        </section>
        <section>
          <h2>Alerts</h2>
          <Alerts desk={desk} />
        </section>
        <section>
          <h2>What happened</h2>
          <Trades trades={view.trades} />
        </section>
      </div>
      <section className={styles.band} id="phone">
        <h2 className="voice">{view.line ? "Your phone is connected." : session.phones ? "Let it ring your real phone." : "Real phones aren’t on yet."}</h2>
        <div>
          <PhoneSection view={view} phones={session.phones} google={session.google} refresh={refresh} />
        </div>
      </section>
      <div className={`${styles.desk} ${styles.pair}`}>
        {view.wallet && (
          <section>
            <h2>Your real Phoenix account</h2>
            <p className={styles.prose}>
              <Link href={`/account?wallet=${view.wallet}`}>See how far its positions are from liquidation.</Link>
            </p>
            <GuardPanel wallet={view.wallet} callLinePct={view.line?.settings.callLinePct ?? CALL_LINE_PCT} />
          </section>
        )}
        <section>
          <h2>Your data</h2>
          <YourData desk={desk} onLeft={() => void refresh()} />
        </section>
      </div>
    </>
  );
}
