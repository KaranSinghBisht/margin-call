/**
 * Decides when this page rings, for anyone without a connected phone. The rules are the watcher's own, so the browser rings exactly
 * when a phone would.
 */

import { type Action, alertDue, type AlertRule, type CallReport, IDLE, joinCall, PLAY_ACT_LINE_PCT, stepWatch, type WatchState } from "@/core";
import type { AlertView, DeskView } from "@/server/app/desk";

export type Incoming = { kind: "danger"; symbol: string } | { kind: "alert"; id: string; rule: AlertRule };
export type Wanted = { kind: "ring"; call: Incoming } | { kind: "backstop" } | { kind: "forget"; id: string } | null;

export const CALL_LINE_PCT = 5;
const RINGS_FOR_MS = 30_000;
const ALERT_TRIES = 3;
const ALERT_AGAIN_MS = 60_000;
const ACCOUNT = 0;

const fresh = (): CallReport => ({ answeredAt: null, talking: false, engaged: false, outcomes: {}, endedAt: null });

/** Their phone does the ringing. */
export const ringsByPhone = ({ line }: DeskView) => line !== null && line.settings.account === "play" && !line.settings.paused;

export class Ringer {
  private state: WatchState = IDLE;
  private report = fresh();
  private readonly tried = new Map<string, { times: number; at: number }>();
  private alert: string | null = null;

  /** What to do now. Safe to ask as often as you like. */
  look(view: DeskView, now: number): Wanted {
    if (ringsByPhone(view)) return null;
    this.giveUp(now);
    const { positions } = view.facts;
    // They started again. What was said about the old account doesn't count for the new one.
    if (this.state.phase !== "ringing" && positions.length === 0 && view.trades.length === 0) this.state = IDLE;
    const reached = positions.filter((position) => position.distancePct !== null);
    const [nearest] = reached;
    const backstop = nearest && nearest.distancePct! <= PLAY_ACT_LINE_PCT && now >= view.holdUntil ? { symbol: nearest.symbol, account: ACCOUNT } : null;
    const { state, decision } = stepWatch({
      state: this.state,
      now,
      distances: nearest ? { [ACCOUNT]: nearest.distancePct! } : {},
      dangers: reached.filter(({ distancePct }) => distancePct! <= CALL_LINE_PCT).map(({ symbol, distancePct }) => ({ symbol, distancePct: distancePct!, account: ACCOUNT })),
      call: this.state.phase === "ringing" ? this.report : null,
      backstop,
    });
    this.state = state;
    if (decision.kind === "backstop") return { kind: "backstop" };
    if (decision.kind === "none") return state.phase === "ringing" ? null : this.nextAlert(view, now);
    this.report = fresh();
    this.alert = null;
    return { kind: "ring", call: { kind: "danger", symbol: decision.symbol } };
  }

  /** A phone stops ringing after a while. */
  private giveUp(now: number): void {
    if (this.state.phase === "ringing" && !this.report.answeredAt && now - this.state.placedAt > RINGS_FOR_MS) this.ended(now);
  }

  private nextAlert({ alerts, facts }: DeskView, now: number): Wanted {
    for (const { id, rule, account } of alerts as AlertView[]) {
      const tried = this.tried.get(id) ?? { times: 0, at: 0 };
      if (account !== "play" || (tried.times === 0 && !alertDue(rule, facts)) || now - tried.at < ALERT_AGAIN_MS) continue;
      if (tried.times >= ALERT_TRIES) return { kind: "forget", id };
      this.tried.set(id, { times: tried.times + 1, at: now });
      this.join(now);
      this.alert = id;
      return { kind: "ring", call: { kind: "alert", id, rule } };
    }
    return null;
  }

  /** A call that isn't a warning. Nothing else rings meanwhile. */
  join(now: number): void {
    this.report = fresh();
    this.alert = null;
    this.state = joinCall(this.state, { callId: "browser", placedAt: now, symbol: "", chat: true });
  }

  /** Returns the alert that this answers, so it can be forgotten. */
  answered(now: number): string | null {
    this.report = { ...this.report, answeredAt: now, talking: true, engaged: true };
    return this.alert;
  }

  did(action: Action): void {
    const outcome = action.kind === "hold" ? { holdMinutes: action.minutes } : action.kind === "cut" ? { cut: "done" as const } : null;
    if (outcome) this.report = { ...this.report, outcomes: { [ACCOUNT]: { ...this.report.outcomes[ACCOUNT], ...outcome } } };
  }

  ended(now: number): void {
    if (this.report.endedAt === null) this.report = { ...this.report, endedAt: now };
  }

  get ringing(): boolean {
    return this.state.phase === "ringing" && this.report.answeredAt === null && this.report.endedAt === null;
  }
}
