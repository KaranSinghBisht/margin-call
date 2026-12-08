"use client";

import { useState } from "react";
import { FREE_MINUTES } from "@/core/plans";
import type { DeskView } from "@/server/app/desk";
import type { LineView } from "@/server/line/view";
import { removePhone, ringMe, saveSettings } from "../phone/api";
import phoneStyles from "../phone/phone.module.css";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { Briefing } from "./Briefing";
import { ConnectPhone } from "./ConnectPhone";
import { Updates } from "./Updates";
import styles from "./desk.module.css";

interface Props {
  view: DeskView;
  phones: boolean;
  google: string | null;
  refresh: () => Promise<void>;
}

export function PhoneSection({ view, phones, google, refresh }: Props) {
  if (view.line) return <Connected view={view} line={view.line} refresh={refresh} />;
  if (!phones) return <p className={styles.prose}>This copy of the site isn’t connected to the phone network. Until it is, this page rings.</p>;
  return (
    <>
      <p className={styles.prose}>
        {view.watcherAt ? "It rings before you’re liquidated, also at 4 AM with this page closed." : "It rings before you’re liquidated. Our watcher isn’t running right now, so it only rings while this page is open."} Every
        phone gets {FREE_MINUTES} free minutes.
      </p>
      <ConnectPhone view={view} google={google} refresh={refresh} />
    </>
  );
}

const minutes = (seconds: number) => Math.floor(seconds / 60);

function watching(view: DeskView): string {
  if (view.line?.settings.paused) return "Warning calls are paused.";
  return view.watcherAt ? "It’s being watched day and night." : "Our watcher isn’t running right now, so it only rings while this page is open.";
}

function Connected({ view, line, refresh }: { view: DeskView; line: LineView; refresh: () => Promise<void> }) {
  const { phone, number, credit, settings } = line;
  const [percent, setPercent] = useState(String(settings.callLinePct));
  const { busy, problem, run } = useTask();
  const wanted = Number(percent);
  const change = (task: () => Promise<unknown>) =>
    run(async () => {
      await task();
      await refresh();
    });
  return (
    <div className={phoneStyles.form}>
      <p>
        It rings <b>{phone}</b> from {number}. Save that number as a contact and let it through Do Not Disturb, or it can’t wake you. Ring it yourself any time and it calls you back.
      </p>
      <p>{watching(view)}</p>
      <div className={styles.credit}>
        <meter min={0} max={credit.of} value={credit.left} aria-label="Free minutes left" />
        {minutes(credit.left)} of {minutes(credit.of)} free minutes left
        <a href="#account">See the plans</a>
      </div>
      {view.kind === "wallet" && (
        <fieldset className={styles.sides} disabled={busy}>
          <legend>Which account should it watch?</legend>
          <label>
            <input type="radio" name="account" checked={settings.account === "play"} onChange={() => change(() => saveSettings({ account: "play" }))} />
            This play account
          </label>
          <label>
            <input type="radio" name="account" checked={settings.account === "phoenix"} onChange={() => change(() => saveSettings({ account: "phoenix" }))} />
            My real Phoenix account
          </label>
        </fieldset>
      )}
      <label className={phoneStyles.inline}>
        Ring me when a position is within
        <input type="number" min={1} max={50} step={0.5} value={percent} onChange={(event) => setPercent(event.target.value)} />% of liquidation
      </label>
      <div className={phoneStyles.actions}>
        <button type="button" className={styles.main} disabled={busy || !(wanted >= 1 && wanted <= 50) || wanted === settings.callLinePct} onClick={() => change(() => saveSettings({ callLinePct: wanted }))}>
          Save
        </button>
        <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => change(() => ringMe(true))}>
          Ring me with the practice night
        </button>
        <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => change(() => saveSettings({ paused: !settings.paused }))}>
          {settings.paused ? "Start warning calls again" : "Pause warning calls"}
        </button>
        <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => change(removePhone)}>
          Remove this phone
        </button>
      </div>
      <Updates key={settings.updates?.everyHours ?? 0} settings={settings} busy={busy} change={change} />
      <Briefing settings={settings} busy={busy} change={change} />
      {view.kind === "wallet" && <p>Removing the phone doesn’t switch off a guard on your Phoenix account. That’s the section below.</p>}
      <Problem text={problem} />
    </div>
  );
}
