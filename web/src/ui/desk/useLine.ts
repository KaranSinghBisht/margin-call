import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountFacts, Action } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { type Acted, Conversation } from "../call/conversation";
import { phone } from "../call/phone-audio";
import { askAboutPlay } from "../call/think";
import { addAlert, letGuardCut, placeBet, readDesk, removeAlert, trade, type Changed } from "./api";
import { type Incoming, Ringer } from "./ringer";
import { saveSettings } from "../phone/api";
import { myTimeZone } from "../phone/timeZone";
import type { Desk } from "./useDesk";

export type LineState = { phase: "idle" | "dialling" } | { phase: "ringing"; about: Incoming } | { phase: "talking"; call: Conversation };

export interface BrowserLine {
  state: LineState;
  answer: () => void;
  ignore: () => void;
  dial: (words?: string) => Promise<void>;
}

const TITLE = "Margin Call is calling";

/** The play account as a call sees it: with its bets, and cover for positions in danger. */
const withBets = (view: DeskView): AccountFacts => ({ ...view.facts, bets: view.bets, cover: view.cover, odds: view.ladder, soon: view.soon });

function send(action: Action): Promise<Changed> {
  // News is ours to send. A call can't set it up.
  if (action.kind === "alert") return action.rule.kind === "news" || action.rule.kind === "briefing" ? Promise.reject(new Error("only we place these calls")) : addAlert(action.rule);
  if (action.kind === "updates") return saveSettings({ updates: action.everyHours === null ? null : { everyHours: action.everyHours, timeZone: myTimeZone() } }).then(async () => ({ desk: await readDesk() }));
  if (action.kind === "cover") return placeBet(action.cover.marketId, "yes", action.usd);
  return trade("call", action);
}

const NEEDS_A_PHONE = "Connect your phone on this page first. Then I can call you.";

/** The phone in the page: it rings by itself when something is wrong, and it can be rung. */
export function useLine({ view, apply, latest }: Desk): BrowserLine {
  const [state, setState] = useState<LineState>({ phase: "idle" });
  const [ringer] = useState(() => new Ringer());
  const current = useRef<Conversation | null>(null);

  const act = useCallback(
    async (action: Action): Promise<Acted> => {
      const { desk, problem } = await apply(send(action));
      if (!problem) ringer.did(action);
      return { after: withBets(desk), problem };
    },
    [apply, ringer],
  );

  const talk = useCallback(
    (open: (call: Conversation) => void) => {
      const call = new Conversation(phone, { facts: () => withBets(latest()), scope: "anytime", act, think: askAboutPlay, refuse: ({ kind }) => (kind === "updates" && !latest().line ? NEEDS_A_PHONE : null) });
      current.current = call;
      phone.claim(call.hangUp);
      setState({ phase: "talking", call });
      void call.ended.then(() => {
        ringer.ended(Date.now());
        if (current.current !== call) return;
        current.current = null;
        setState({ phase: "idle" });
      });
      open(call);
      return call;
    },
    [act, latest, ringer],
  );

  // Every new view is a chance to ring.
  useEffect(() => {
    const wanted = ringer.look(view, Date.now());
    if (wanted?.kind === "ring") {
      phone.startRinging();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the view comes from outside, and so does the decision to ring
      setState({ phase: "ringing", about: wanted.call });
    } else if (!ringer.ringing) {
      phone.stopRinging();
      setState((now) => (now.phase === "ringing" ? { phase: "idle" } : now));
    }
    if (wanted?.kind === "backstop") void apply(letGuardCut()).catch(() => undefined);
    if (wanted?.kind === "forget") void apply(removeAlert(wanted.id)).catch(() => undefined);
  }, [view, apply, ringer]);

  useEffect(() => {
    if (state.phase !== "ringing") return;
    const before = document.title;
    document.title = TITLE;
    return () => {
      document.title = before;
    };
  }, [state.phase]);

  useEffect(() => () => {
    phone.stopRinging();
    current.current?.hangUp();
  }, []);

  const answer = useCallback(() => {
    if (state.phase !== "ringing") return;
    const { about } = state;
    phone.open();
    phone.stopRinging();
    const alert = ringer.answered(Date.now());
    if (alert) void apply(removeAlert(alert)).catch(() => undefined);
    talk((call) => (about.kind === "alert" ? call.openAbout(about.rule) : call.open("ring", about.symbol)));
  }, [state, ringer, apply, talk]);

  const ignore = useCallback(() => {
    phone.stopRinging();
    ringer.ended(Date.now());
    setState({ phase: "idle" });
  }, [ringer]);

  const dial = useCallback(
    async (words?: string) => {
      phone.open();
      ringer.join(Date.now());
      setState({ phase: "dialling" });
      await phone.ringOut();
      ringer.answered(Date.now());
      const call = talk((one) => one.open("ask"));
      if (words) call.hear(words);
    },
    [ringer, talk],
  );

  return { state, answer, ignore, dial };
}
