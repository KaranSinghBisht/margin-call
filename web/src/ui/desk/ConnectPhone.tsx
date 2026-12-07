"use client";

import { useEffect, useState } from "react";
import { toE164 } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { ApiProblem, checkPhone, type Connecting, ringNumber, saveSettings, signAndRing } from "../phone/api";
import { myTimeZone } from "../phone/timeZone";
import phoneStyles from "../phone/phone.module.css";
import { Problem } from "../phone/Problem";
import { explain, useTask } from "../phone/useTask";
import { useWallets } from "../phone/wallets";
import { WaysIn } from "./WaysIn";
import styles from "./desk.module.css";

interface Props {
  view: DeskView;
  google: string | null;
  /** Reads everything again, as whoever is signed in now. */
  refresh: () => Promise<void>;
}

/** From no phone to a connected one: sign in, type the number here, type the code there. */
export function ConnectPhone({ view, google, refresh }: Props) {
  const [ringing, setRinging] = useState<Connecting | null>(null);
  if (view.kind === "guest") {
    return (
      <>
        <p className={styles.prose}>Sign in first, so that only you can change where it rings. Your play account comes along.</p>
        <WaysIn google={google} onIn={refresh} quiet />
      </>
    );
  }
  if (ringing) return <Code ringing={ringing} onDone={refresh} onStartOver={() => setRinging(null)} />;
  return <PhoneNumber view={view} google={google} refresh={refresh} onRinging={setRinging} />;
}

function PhoneNumber({ view, google, refresh, onRinging }: Props & { onRinging: (ringing: Connecting) => void }) {
  const [phone, setPhone] = useState("");
  const wallets = useWallets();
  const { busy, problem, code, run } = useTask();
  const ring = (how: (number: string) => Promise<Connecting>) =>
    run(async () => {
      const number = toE164(phone);
      if (!number) throw new ApiProblem("bad-phone");
      onRinging(await how(number));
    });
  return (
    <form className={phoneStyles.form} onSubmit={(event) => event.preventDefault()}>
      <label className={phoneStyles.field}>
        Phone number, with country code
        <input type="tel" autoComplete="tel" placeholder="+91 98765 43210" value={phone} maxLength={30} onChange={(event) => setPhone(event.target.value)} />
      </label>
      <div className={phoneStyles.actions}>
        {view.kind === "google" ? (
          <button type="button" className={styles.main} disabled={busy} onClick={() => ring(ringNumber)}>
            Ring me
          </button>
        ) : (
          wallets.map((wallet) => (
            <button key={wallet.name} type="button" className={styles.main} disabled={busy} onClick={() => ring((number) => signAndRing(wallet, view.wallet!, number))}>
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

const CHECK_MS = 1_500;

interface PhoneCheck {
  /** The call ended, and nobody typed the code. */
  over: boolean;
  problem: string | null;
}

/** Asks our server until the code has been typed on the phone, or the call is over. */
function usePhoneCheck(setup: string, onDone: () => Promise<void>): PhoneCheck {
  const [state, setState] = useState<PhoneCheck>({ over: false, problem: null });
  useEffect(() => {
    let left = false;
    let timer = setTimeout(check, CHECK_MS);
    async function check() {
      try {
        const { line, over } = await checkPhone(setup);
        if (left) return;
        if (line) {
          // So that calls asked for on the phone keep to their day. Without it we go by the country of the number.
          await saveSettings({ timeZone: myTimeZone() }).catch(() => undefined);
          return await onDone();
        }
        if (over) return setState({ over: true, problem: null });
      } catch (error) {
        if (left) return;
        setState({ over: false, problem: explain(error) });
        if (error instanceof ApiProblem && error.code === "expired") return;
      }
      timer = setTimeout(check, CHECK_MS);
    }
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [setup, onDone]);
  return state;
}

function Code({ ringing, onDone, onStartOver }: { ringing: Connecting; onDone: () => Promise<void>; onStartOver: () => void }) {
  const { setup, code, phone, from } = ringing;
  const { over, problem } = usePhoneCheck(setup, onDone);
  if (over) return <Missed phone={phone} from={from} onStartOver={onStartOver} />;
  return (
    <div className={phoneStyles.form}>
      <p>
        It’s ringing {phone} from <b>{from}</b>. Answer, open the keypad and type:
      </p>
      <p className={`figures ${phoneStyles.code}`} aria-label={[...code].join(" ")}>
        {[...code].map((digit, place) => (
          <span key={place} aria-hidden>
            {digit}
          </span>
        ))}
      </p>
      <button type="button" className={phoneStyles.quiet} onClick={onStartOver}>
        It didn’t ring. Start again
      </button>
      <Problem text={problem} />
    </div>
  );
}

/** The usual reason is a silenced phone, and then a warning at 4 AM wouldn't get through either. */
function Missed({ phone, from, onStartOver }: Pick<Connecting, "phone" | "from"> & { onStartOver: () => void }) {
  return (
    <div className={phoneStyles.form} role="status">
      <p>
        <b>We rang {phone}, but the call ended without the code.</b>
      </p>
      <p>
        Didn’t hear it? Look for a missed call from {from}. If there is one, your phone was silenced: switch off Do Not Disturb, or save that number as a contact and let it through. That way it can wake you later, too.
      </p>
      <div className={phoneStyles.actions}>
        <button type="button" className={styles.main} onClick={onStartOver}>
          Try again
        </button>
      </div>
    </div>
  );
}
