import { type FormEvent, useState } from "react";
import type { Conversation } from "./conversation";
import { useListening } from "./useListening";
import styles from "./call.module.css";

interface Props {
  call: Conversation;
  questions: readonly string[];
  hint?: string;
}

/** Three ways to ask: tap a question, say it, or type it. */
export function SpeakOrType({ call, questions, hint = "Ask anything" }: Props) {
  const [words, setWords] = useState("");
  const { supported, listening, toggle } = useListening(call.hear);
  const send = (event: FormEvent) => {
    event.preventDefault();
    call.hear(words);
    setWords("");
  };
  return (
    <div className={styles.ask}>
      {questions.length > 0 && <ul className={styles.questions}>
        {questions.map((question) => (
          <li key={question}>
            <button type="button" onClick={() => call.hear(question)}>
              {question}
            </button>
          </li>
        ))}
      </ul>}
      <form className={styles.type} onSubmit={send}>
        <label className="visually-hidden" htmlFor="call-question">
          Ask about the position
        </label>
        <input
          id="call-question"
          value={words}
          onChange={(event) => setWords(event.target.value)}
          placeholder={listening ? "Listening" : hint}
          maxLength={200}
          autoComplete="off"
        />
        {supported && (
          <button type="button" aria-pressed={listening} onClick={toggle}>
            {listening ? "Stop" : "Speak"}
          </button>
        )}
        <button type="submit" disabled={!words.trim()}>
          Ask
        </button>
      </form>
    </div>
  );
}
