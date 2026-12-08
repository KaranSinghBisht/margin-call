"use client";

import Link from "next/link";
import { useState } from "react";
import type { DeskView } from "@/server/app/desk";
import { phone } from "../call/phone-audio";
import { saveSettings } from "../phone/api";
import { GuardPanel } from "../phone/GuardPanel";
import { watchedBy } from "../phone/watched";
import { Plans } from "../plans/Plans";
import { REPOSITORY } from "../shell/Header";
import { Alerts } from "./Alerts";
import { AppBar } from "./AppBar";
import type { SessionView } from "./api";
import { BetForm } from "./BetForm";
import { Bets } from "./Bets";
import { PhonePanel } from "./PhonePanel";
import { PhoneSection } from "./PhoneSection";
import { Positions, Trades } from "./Positions";
import { CALL_LINE_PCT } from "./ringer";
import { Stage } from "./Stage";
import { Summary } from "./Summary";
import { Tabs } from "./Tabs";
import { TradeForm } from "./TradeForm";
import { type Desk, useDesk } from "./useDesk";
import { useLine } from "./useLine";
import { usePriceTest } from "./usePriceTest";
import { useView } from "./useView";
import { WaysIn } from "./WaysIn";
import { YourData } from "./YourData";
import deskStyles from "./desk.module.css";
import styles from "./workspace.module.css";

interface Props {
  first: DeskView;
  session: SessionView;
  refresh: () => Promise<void>;
}

/** One screen: what you have on the left, the phone on the right. The phone stays, whichever part is open. */
export function Workspace({ first, session, refresh }: Props) {
  const desk = useDesk(first);
  const line = useLine(desk);
  const part = useView();
  return (
    // Browsers only allow sound after a touch, and the page has to be able to ring later.
    <div className={styles.frame} onPointerDown={() => phone.open()}>
      <AppBar view={part} line={desk.view.line} phones={session.phones} />
      <main className={styles.main} data-view={part}>
        <h1 className="visually-hidden">Your dashboard</h1>
        {part === "desk" && <TradingDesk desk={desk} />}
        {part === "phone" && <PhoneView desk={desk} session={session} refresh={refresh} />}
        {part === "account" && <AccountView desk={desk} session={session} refresh={refresh} />}
      </main>
      <aside className={styles.rail} aria-label="Phone">
        <PhonePanel view={desk.view} line={line} />
      </aside>
      <p className={styles.small}>Play money. Not made by Phoenix, Jupiter or World, and not financial advice.</p>
    </div>
  );
}

type Book = "positions" | "bets" | "alerts" | "history";

function TradingDesk({ desk }: { desk: Desk }) {
  const { view, stale } = desk;
  const test = usePriceTest(desk);
  const [ticket, setTicket] = useState<"trade" | "bet">("trade");
  const [book, setBook] = useState<Book>("positions");
  const open = view.bets.filter((bet) => bet.status === "open").length;
  return (
    <>
      <Summary view={view} test={test} stale={stale} />
      <section className={`notched ${styles.ticket}`} aria-label="Ticket">
        <Tabs label="What to open" tabs={[{ id: "trade", label: "Trade" }, { id: "bet", label: "Bet" }]} active={ticket} onPick={setTicket}>
          {ticket === "trade" ? <TradeForm desk={desk} onTraded={() => setBook("positions")} /> : <BetForm desk={desk} onPlaced={() => setBook("bets")} />}
        </Tabs>
      </section>
      <Stage desk={desk} test={test} />
      <section className={`notched ${styles.book}`} aria-label="What you have">
        <Tabs
          label="What you have"
          tabs={[{ id: "positions", label: "Positions", count: view.facts.positions.length }, { id: "bets", label: "Bets", count: open }, { id: "alerts", label: "Alerts", count: view.alerts.length }, { id: "history", label: "History" }]}
          active={book}
          onPick={setBook}
        >
          {book === "positions" && <Positions desk={desk} />}
          {book === "bets" && <Bets desk={desk} />}
          {book === "alerts" && <Alerts desk={desk} />}
          {book === "history" && <Trades trades={view.trades} />}
        </Tabs>
      </section>
    </>
  );
}

interface PartProps {
  desk: Desk;
  session: SessionView;
  refresh: () => Promise<void>;
}

function PhoneView({ desk: { view }, session, refresh }: PartProps) {
  return (
    <>
      <section className={`notched ${styles.sheet}`}>
        <h2>{view.line ? "Your phone is connected" : session.phones ? "Let it ring your real phone" : "Real phones aren’t on yet"}</h2>
        <PhoneSection view={view} phones={session.phones} google={session.google} refresh={refresh} />
      </section>
      {view.wallet && (
        <section className={`notched ${styles.sheet}`}>
          <h2>Your real Phoenix account</h2>
          <p className={deskStyles.prose}>
            <Link href={`/account?wallet=${view.wallet}`}>See how far its positions are from liquidation</Link>
          </p>
          <GuardPanel
            wallet={view.wallet}
            callLinePct={view.line?.settings.callLinePct ?? CALL_LINE_PCT}
            watched={watchedBy(view)}
            watchThis={async () => {
              await saveSettings({ account: "phoenix" });
              await refresh();
            }}
          />
        </section>
      )}
    </>
  );
}

const WHO: Record<DeskView["kind"], string> = { guest: "You’re here as a guest", google: "You’re signed in with Google", wallet: "You’re signed in with your wallet" };

function AccountView({ desk, session, refresh }: PartProps) {
  const { view } = desk;
  return (
    <>
      <section className={`notched ${styles.sheet}`}>
        <h2>{WHO[view.kind]}</h2>
        {view.kind === "guest" ? (
          <>
            <p className={deskStyles.prose}>Sign in to keep this account and connect your phone. Everything you have here comes along.</p>
            <WaysIn google={session.google} onIn={refresh} quiet />
          </>
        ) : (
          view.wallet && <p className={deskStyles.address}>{view.wallet}</p>
        )}
        <p className={deskStyles.prose}>
          <Link href="/account">Check any Phoenix wallet</Link> or <a href={REPOSITORY}>read the code</a>.
        </p>
      </section>
      <section className={`notched ${styles.sheet}`}>
        <h2>Your data</h2>
        <YourData desk={desk} onLeft={() => void refresh()} />
      </section>
      <section className={`notched ${styles.sheet} ${styles.wide}`}>
        <h2>Plans</h2>
        <p className={deskStyles.prose}>Warnings about your real positions never use up your minutes. Every lit window is one minute to talk.</p>
        <Plans inside />
      </section>
    </>
  );
}
