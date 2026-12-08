/** The phone and guard parts of our API, as the page uses them. */

import { connectMessage, signInMessage } from "@/core";
import type { LineSettings } from "@/server/line/lines";
import type { LineView } from "@/server/line/view";
import { connect, signText } from "./wallet-actions";
import type { Wallet } from "./wallets";

export interface GuardChoices {
  callLineBps: number;
  actLineBps: number;
  backstopCutBps: number;
  maxSlippageBps: number;
  anytime: boolean;
}

export interface GuardedAccount {
  subaccount: number;
  armed: boolean;
  delegate: "nobody" | "guard" | "someone else" | null;
  settings: GuardChoices | null;
  /** The backstop is paused. */
  onHold: boolean;
  /** When that hold ends, in milliseconds. Null when there is none, or when the server couldn't tell how fast Solana's slots come. */
  holdUntil: number | null;
  symbols: string[];
}

/** A phone that is ringing, waiting for the code on this screen. */
export interface Connecting {
  setup: string;
  code: string;
  phone: string;
  /** Our number. */
  from: string;
}

export class ApiProblem extends Error {
  override name = "ApiProblem";
  constructor(readonly code: string) {
    super(code);
  }
}

export async function ask<T>(path: string, body?: object): Promise<T> {
  const options = body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {};
  const response = await fetch(path, { cache: "no-store", ...options }).catch(() => null);
  const reply = (await response?.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response?.ok || !reply) throw new ApiProblem(reply?.error ?? "unavailable");
  return reply;
}

/** The line is null until the code has been typed on the phone. `over` if the call ended without it. */
export const checkPhone = (setup: string) => ask<{ line: LineView | null; over?: boolean }>("/api/line/finish", { setup });
export const saveSettings = (change: Partial<LineSettings>) => ask<{ line: LineView }>("/api/line/settings", change);
export const removePhone = () => ask<{ line: null }>("/api/line/remove", {});
export const ringMe = (practice: boolean, briefing = false) => ask<{ phone: string }>("/api/line/ring", { practice, briefing });

const now = () => ({ host: window.location.host, signedAt: new Date().toISOString() });

/** For someone who has just signed in with Google. `phone` must be in international format already. */
export const ringNumber = (phone: string) => ask<Connecting>("/api/line/start", { phone });

/** The same, for a wallet: our server checks its signature, then rings. */
export async function signAndRing(wallet: Wallet, address: string, phone: string): Promise<Connecting> {
  const account = await connect(wallet, address);
  const { host, signedAt } = now();
  const signature = await signText(wallet, account, connectMessage({ host, wallet: account.address, phone, signedAt }));
  return ask("/api/line/start", { wallet: account.address, phone, signedAt, signature });
}

export async function signIn(wallet: Wallet): Promise<void> {
  const account = await connect(wallet);
  const { host, signedAt } = now();
  const signature = await signText(wallet, account, signInMessage({ host, wallet: account.address, signedAt }));
  await ask("/api/session/wallet", { wallet: account.address, signedAt, signature });
}

export const readGuards = (wallet: string) => ask<{ accounts: GuardedAccount[] }>(`/api/guard?wallet=${encodeURIComponent(wallet)}`);

type GuardRequest = { action: "arm"; subaccount: number; settings: GuardChoices } | { action: "disarm"; subaccount: number };
export const guardTransaction = (wallet: string, request: GuardRequest) => ask<{ transaction: string }>("/api/guard/transaction", { wallet, ...request });
