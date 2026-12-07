"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import { type AccountFacts, shortName } from "@/core";
import { CallPanel } from "../call/CallPanel";
import { useOutgoingCall } from "../call/useCall";
import { Flight } from "./Flight";
import { Headline } from "./Headline";
import { Loading } from "./Loading";
import { Missing } from "./Missing";
import { Positions } from "./Positions";
import { SkyNow } from "./SkyNow";
import { Summary } from "./Summary";
import { useAccount } from "./useAccount";
import { callAboutWallet } from "./wallet-line";
import styles from "./account.module.css";

/** Margin Call's defaults, until the owner chooses their own. */
const CALL_LINE_PCT = 5;
const ACT_LINE_PCT = 2;

function questionsAbout(facts: AccountFacts): string[] {
  const [nearest] = facts.positions;
  if (!nearest) return ["How much is my account worth?"];
  return ["How am I doing?", `What if ${shortName(nearest)} ${nearest.side === "long" ? "drops" : "goes up"} 10%?`, "Where do I get liquidated?"];
}

export function AccountView({ wallet }: { wallet: string }) {
  const account = useAccount(wallet);
  if (account.status === "missing") return <Missing reason={account.reason} />;
  if (account.status === "loading") return <Loading />;
  return <Account facts={account.facts} stale={account.stale} />;
}

function Account({ facts, stale }: { facts: AccountFacts; stale: boolean }) {
  const latest = useRef(facts);
  useEffect(() => {
    latest.current = facts;
  }, [facts]);
  const { call, status, dial } = useOutgoingCall(useCallback((audio) => callAboutWallet(audio, () => latest.current), []));
  return (
    <>
      <SkyNow>
        <div className={styles.scene}>
          <div data-words>
            {call ? (
              <CallPanel call={call} questions={questionsAbout(facts)} tone="sky" />
            ) : (
              <>
                <Headline facts={facts} callLinePct={CALL_LINE_PCT} />
                <button type="button" className={styles.call} onClick={() => dial()} disabled={status === "dialling"}>
                  {status === "dialling" ? "Ringing" : "Call and ask about it"}
                </button>
              </>
            )}
          </div>
          {facts.positions.length > 0 && <Flight positions={facts.positions} callLinePct={CALL_LINE_PCT} actLinePct={ACT_LINE_PCT} />}
        </div>
      </SkyNow>
      <div className={styles.details}>
        <Summary facts={facts} stale={stale} />
        {facts.positions.length > 0 && <Positions positions={facts.positions} />}
        <p>
          <Link href="/phone">Have it ring your phone</Link> or <Link href="/account">check another wallet</Link>.
        </p>
      </div>
    </>
  );
}
