"use client";

import { useState } from "react";
import { toE164 } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { ApiProblem, type CodeSent, confirmCode, sendCode, sendCodeTo } from "../phone/api";
import phoneStyles from "../phone/phone.module.css";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { useWallets } from "../phone/wallets";
import { WaysIn } from "./WaysIn";
import styles from "./desk.module.css";

interface Props {
  view: DeskView;
  google: string | null;
  /** Reads everything again, as whoever is signed in now. */
  refresh: () => Promise<void>;
}

/** From no phone to a connected one: sign in, type the number, type the code. */
export function ConnectPhone({ view, google, refresh }: Props) {
  const [sent, setSent] = useState<CodeSent | null>(null);
  if (view.kind === "guest") {
    return (
      <>
        <p className={styles.prose}>Sign in first, so that only you can change where it rings. Your play account comes along.</p>
        <WaysIn google={google} onIn={refresh} quiet />
      </>
    );
  }
  if (sent) return <Code sent={sent} onDone={refresh} onStartOver={() => setSent(null)} />;
  return <PhoneNumber view={view} google={google} refresh={refresh} onSent={setSent} />;
}

function PhoneNumber({ view, google, refresh, onSent }: Props & { onSent: (sent: CodeSent) => void }) {
  const [phone, setPhone] = useState("");
  const wallets = useWallets();
  const { busy, problem, code, run } = useTask();
  const send = (how: (number: string) => Promise<CodeSent>) =>
    run(async () => {
      const number = toE164(phone);
      if (!number) throw new ApiProblem("bad-phone");
      onSent(await how(number));
    });
  return (
    <form className={phoneStyles.form} onSubmit={(event) => event.preventDefault()}>
      <label className={phoneStyles.field}>
        Phone number, with country code
        <input type="tel" autoComplete="tel" placeholder="+91 98765 43210" value={phone} maxLength={30} onChange={(event) => setPhone(event.target.value)} />
      </label>
      <div className={phoneStyles.actions}>
        {view.kind === "google" ? (
          <button type="button" className={styles.main} disabled={busy} onClick={() => send(sendCodeTo)}>
            Ring me with a code
          </button>
        ) : (
          wallets.map((wallet) => (
            <button key={wallet.name} type="button" className={styles.main} disabled={busy} onClick={() => send((number) => sendCode(wallet, view.wallet!, number))}>
              Sign with {wallet.name} and ring me
            </button>
          ))
        )}
      </div>
      <p>It’s stored encrypted, never shown in full again, and deleted the moment you remove it.</p>
      <Problem text={problem} />
      {code === "sign-in-again" && <WaysIn google={google} onIn={refresh} quiet />}
    </form>
  );
}

function Code({ sent, onDone, onStartOver }: { sent: CodeSent; onDone: () => Promise<void>; onStartOver: () => void }) {
  const [digits, setDigits] = useState("");
  const { busy, problem, run } = useTask();
  const check = () =>
    run(async () => {
      await confirmCode(sent.setup, digits);
      await onDone();
    });
  return (
    <form
      className={phoneStyles.form}
      onSubmit={(event) => {
        event.preventDefault();
        void check();
      }}
    >
      <p>It’s ringing {sent.phone}. Answer, press any key, and it reads out a 6-digit code.</p>
      <label className={phoneStyles.field}>
        The code
        <input className="figures" inputMode="numeric" autoComplete="one-time-code" autoFocus value={digits} onChange={(event) => setDigits(event.target.value.replace(/\D/g, "").slice(0, 6))} />
      </label>
      <div className={phoneStyles.actions}>
        <button type="submit" className={styles.main} disabled={busy || digits.length < 6}>
          Connect this phone
        </button>
        <button type="button" className={phoneStyles.quiet} onClick={onStartOver}>
          It didn’t ring. Start again
        </button>
      </div>
      <Problem text={problem} />
    </form>
  );
}
