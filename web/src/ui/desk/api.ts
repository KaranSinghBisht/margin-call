/** The dashboard's part of our API. */

import type { Action, ActionProblem, AlertRule, Unasked } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { ask } from "../phone/api";

export interface SessionView {
  ready: boolean;
  /** Phones can be connected here. */
  phones: boolean;
  /** The client id for Google's button, or null when it's off. */
  google: string | null;
  kind: DeskView["kind"] | null;
  wallet: string | null;
}

export interface Changed {
  desk: DeskView;
  problem?: ActionProblem;
}

export const readSession = () => ask<SessionView>("/api/session");
export const enterAsGuest = () => ask<unknown>("/api/session/guest", {});
export const enterWithGoogle = (credential: string) => ask<unknown>("/api/session/google", { credential });
export const signOut = () => ask<unknown>("/api/session/end", {});
export const forgetMe = () => ask<unknown>("/api/session/forget", {});

export const readDesk = () => ask<DeskView>("/api/desk");
export const trade = (by: "site" | "call", action: Exclude<Action, { kind: "alert" | "updates" }>) => ask<Changed>("/api/desk/trade", { by, action });
export const letGuardCut = () => ask<Changed>("/api/desk/backstop", {});
export const movePrices = (pct: number) => ask<Changed>("/api/desk/pretend", { pct });
export const startAgain = () => ask<Changed>("/api/desk/reset", {});
export const removeAlert = (id: string) => ask<Changed>("/api/desk/alert/remove", { id });
export const placeBet = (marketId: string, side: "yes" | "no", usd: number) => ask<Changed>("/api/desk/bet", { marketId, side, usd });
export const sellBet = (id: string) => ask<Changed>("/api/desk/bet/sell", { id });

const SAID: Record<string, string> = { "Your account has doubled.": "doubled", "Your account has lost half.": "half" };

/** The server writes the words itself, so only the meaning travels. */
export function addAlert(rule: Exclude<AlertRule, Unasked>): Promise<Changed> {
  const { kind, above, at } = rule;
  return ask("/api/desk/alert", rule.kind === "price" ? { kind, above, at, symbol: rule.symbol } : { kind, above, at, said: SAID[rule.said] });
}
