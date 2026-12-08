"use client";

import { useState } from "react";
import phoneStyles from "../phone/phone.module.css";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { forgetMe, signOut, startAgain } from "./api";
import type { Desk } from "./useDesk";
import styles from "./desk.module.css";

/** What is stored, and the buttons that end it. */
export function YourData({ desk, onLeft }: { desk: Desk; onLeft: () => void }) {
  const [sure, setSure] = useState(false);
  const { busy, problem, run } = useTask();
  const leave = (how: () => Promise<unknown>) =>
    run(async () => {
      await how();
      onLeft();
    });
  return (
    <>
      <p className={styles.prose}>
        We keep this play account, your alerts and, if you connect one, your phone number in encrypted form. No name, no email address, no recordings of calls. What’s said on a call shows on your own dashboard, and is deleted 15 minutes later. A question our own answers don’t cover goes to Claude, an AI model, directly or through OpenRouter, with your positions and bets but never your phone number. Calls go through Twilio, our phone provider, which gets your number and what is said, and the live voice is made by ElevenLabs. A play account nobody uses is deleted after 90 days. A connected phone stays until you remove it. One thing stays after you delete everything: how many free minutes a phone has used, under a scrambled version of its number.
      </p>
      <div className={phoneStyles.actions}>
        <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => run(async () => void (await desk.apply(startAgain())))}>
          Start again with $1,000
        </button>
        <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => leave(signOut)}>
          Sign out
        </button>
        {sure ? (
          <button type="button" className={styles.delete} disabled={busy} onClick={() => leave(forgetMe)}>
            Yes, delete everything now
          </button>
        ) : (
          <button type="button" className={phoneStyles.quiet} disabled={busy} onClick={() => setSure(true)}>
            Delete everything about me
          </button>
        )}
      </div>
      <Problem text={problem} />
    </>
  );
}
