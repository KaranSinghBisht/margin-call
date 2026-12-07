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
  /** When a hold ends, in milliseconds, or null when it isn't on hold. */
  holdUntil: number | null;
  symbols: string[];
}

export interface CodeSent {
  setup: string;
  phone: string;
}

export class ApiProblem extends Error {
  override name = "ApiProblem";
  constructor(
    readonly code: string,
    readonly triesLeft?: number,
  ) {
    super(code);
  }
}

export async function ask<T>(path: string, body?: object): Promise<T> {
  const options = body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {};
  const response = await fetch(path, { cache: "no-store", ...options }).catch(() => null);
  const reply = (await response?.json().catch(() => null)) as (T & { error?: string; triesLeft?: number }) | null;
  if (!response?.ok || !reply) throw new ApiProblem(reply?.error ?? "unavailable", reply?.triesLeft);
  return reply;
}

export const confirmCode = (setup: string, code: string) => ask<{ line: LineView }>("/api/line/confirm", { setup, code });
export const saveSettings = (change: Partial<LineSettings>) => ask<{ line: LineView }>("/api/line/settings", change);
export const removePhone = () => ask<{ line: null }>("/api/line/remove", {});
export const ringMe = (practice: boolean) => ask<{ phone: string }>("/api/line/ring", { practice });

const now = () => ({ host: window.location.host, signedAt: new Date().toISOString() });

/** For someone who has just signed in with Google. `phone` must be in international format already. */
export const sendCodeTo = (phone: string) => ask<CodeSent>("/api/line/start", { phone });

/** The same, for a wallet: our server checks its signature, then rings with a code. */
export async function sendCode(wallet: Wallet, address: string, phone: string): Promise<CodeSent> {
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
