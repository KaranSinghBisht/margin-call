"use client";

import { type FormEvent, useState } from "react";
import type { AlertRule, Unasked } from "@/core";
import { dollars, price } from "../format";
import { ApiProblem } from "../phone/api";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { addAlert, removeAlert } from "./api";
import type { Desk } from "./useDesk";
import styles from "./desk.module.css";

function inWords(rule: AlertRule): string {
  if (rule.kind === "news") return rule.said;
  if (rule.kind === "briefing") return "A daily briefing";
  if (rule.kind === "price") return `When ${rule.symbol} gets ${rule.above ? "up" : "down"} to ${price(rule.at)}`;
  return `When your account is ${rule.above ? "up" : "down"} to ${dollars(rule.at)}`;
}

const DOUBLED = "account";

/** "Call me when SOL hits 70." Also works by saying it on the phone. */
export function Alerts({ desk: { view, apply } }: { desk: Desk }) {
  const { facts, alerts } = view;
  const { markets = [] } = facts;
  const [about, setAbout] = useState("SOL");
  const [at, setAt] = useState("");
  const { busy, problem, run } = useTask();
  const quote = markets.find(({ symbol }) => symbol === about);
  const wanted = Number(at);

  const ruleFrom = (): Exclude<AlertRule, Unasked> => {
    if (!quote) return { kind: "equity", above: true, at: facts.equityUsd * 2, said: "Your account has doubled." };
    if (!(wanted > 0)) throw new ApiProblem("bad-price");
    return { kind: "price", symbol: quote.symbol, spoken: quote.spoken, above: wanted > quote.price, at: wanted };
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await apply(addAlert(ruleFrom()));
      setAt("");
    });
  };
  return (
    <>
      <form className={styles.alert} onSubmit={add}>
        <label>
          Call me when
          <select value={about} onChange={(event) => setAbout(event.target.value)}>
            <option value={DOUBLED}>my account doubles</option>
            {markets.map(({ symbol, price: now }) => (
              <option key={symbol} value={symbol}>
                {symbol} (now {price(now)}) reaches
              </option>
            ))}
          </select>
        </label>
        {quote && (
          <label>
            Price
            <input className="figures" inputMode="decimal" placeholder={String(Number((quote.price * 1.1).toPrecision(3)))} value={at} maxLength={12} onChange={(event) => setAt(event.target.value.replace(/[^\d.]/g, ""))} />
          </label>
        )}
        <button type="submit" className={styles.main} disabled={busy}>
          Add alert
        </button>
      </form>
      <Problem text={problem} />
      <ul className={styles.alerts}>
        {alerts.map(({ id, rule }) => (
          <li key={id}>
            {inWords(rule)}
            <button type="button" disabled={busy} aria-label={`Remove: ${inWords(rule)}`} onClick={() => run(async () => void (await apply(removeAlert(id))))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
