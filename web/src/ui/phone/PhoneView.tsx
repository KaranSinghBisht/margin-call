"use client";

import { useEffect, useState } from "react";
import type { LineView } from "@/server/line/view";
import { SkyNow } from "../account/SkyNow";
import accountStyles from "../account/account.module.css";
import { type CodeSent, readLine } from "./api";
import { Connected } from "./Connected";
import { EnterCode } from "./EnterCode";
import { GuardPanel } from "./GuardPanel";
import { LineSettings } from "./LineSettings";
import { NumberForm } from "./NumberForm";
import styles from "./phone.module.css";

type Step =
  | { name: "loading" | "off" | "down" | "number" }
  | { name: "code"; sent: CodeSent }
  | { name: "connected"; line: LineView };

const NOTICES = {
  loading: { title: "Which phone should it ring?", detail: "One moment." },
  off: { title: "Phone calls aren’t switched on here yet.", detail: "You can still hear the whole call on the front page." },
  down: { title: "Our server isn’t answering.", detail: "Reload the page in a minute." },
};

async function firstStep(): Promise<Step> {
  const { ready, line } = await readLine();
  if (!ready) return { name: "off" };
  return line ? { name: "connected", line } : { name: "number" };
}

/** Connecting a phone, and everything you can change about it afterwards. */
export function PhoneView() {
  const [step, setStep] = useState<Step>({ name: "loading" });
  useEffect(() => {
    let gone = false;
    const show = (next: Step) => {
      if (!gone) setStep(next);
    };
    firstStep().then(show, () => show({ name: "down" }));
    return () => {
      gone = true;
    };
  }, []);

  const connected = (line: LineView) => setStep({ name: "connected", line });
  const startOver = () => setStep({ name: "number" });
  return (
    <>
      <SkyNow>
        <div className={accountStyles.scene}>
          <div data-words>
            {step.name === "number" && <NumberForm onCode={(sent) => setStep({ name: "code", sent })} onSignedIn={connected} />}
            {step.name === "code" && <EnterCode sent={step.sent} onConnected={connected} onStartOver={startOver} />}
            {step.name === "connected" && <Connected line={step.line} />}
            {step.name in NOTICES && <Notice {...NOTICES[step.name as keyof typeof NOTICES]} />}
          </div>
        </div>
      </SkyNow>
      {step.name === "connected" && (
        <div className={styles.panels}>
          <LineSettings line={step.line} onChange={connected} onRemoved={startOver} />
          <GuardPanel wallet={step.line.wallet} callLinePct={step.line.settings.callLinePct} />
        </div>
      )}
    </>
  );
}

function Notice({ title, detail }: { title: string; detail: string }) {
  return (
    <>
      <h1 className={`voice ${accountStyles.headline}`}>{title}</h1>
      <p className={accountStyles.detail}>{detail}</p>
    </>
  );
}
