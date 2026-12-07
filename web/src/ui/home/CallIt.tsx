"use client";

import { CallPanel } from "../call/CallPanel";
import { Handset } from "../call/Handset";
import { useOutgoingCall } from "../call/useCall";
import callStyles from "../call/call.module.css";
import { callPracticeLine } from "./practice-line";
import styles from "./home.module.css";

const QUESTIONS = ["How much am I down?", "What if SOL drops to 60?", "Close it"];
const LABELS = { idle: "Call", dialling: "Ringing", talking: "Call", ended: "Call again" };

/** You ring it. The practice account from the replay picks up where noon left it. */
export function CallIt() {
  const { call, status, dial } = useOutgoingCall(callPracticeLine);
  const ringing = status === "dialling";
  return (
    <section id="call-it" className={styles.callIt}>
      <div className={styles.columns}>
        <div>
          <h2 className={`voice ${styles.title}`}>Call it yourself.</h2>
          <div className={styles.prose}>
            <p>Ring any time and ask about your positions in plain words. Anything that trades is read back first, and only a clear yes goes ahead.</p>
            <p className={styles.aside}>This line is connected to the practice account, at noon after the crash.</p>
          </div>
        </div>
        <div className={styles.line}>
          {call ? (
            <CallPanel call={call} questions={QUESTIONS} tone="day" />
          ) : (
            <div className={callStyles.panel} data-tone="day">
              <button type="button" className={callStyles.control} data-kind="answer" onClick={() => dial()} disabled={ringing}>
                <span className={callStyles.disc}>
                  <Handset />
                </span>
                {LABELS[status]}
              </button>
              <div className={callStyles.ask}>
                <p>Or call with a question ready:</p>
                <ul className={callStyles.questions}>
                  {QUESTIONS.map((question) => (
                    <li key={question}>
                      <button type="button" onClick={() => dial(question)} disabled={ringing}>
                        {question}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
