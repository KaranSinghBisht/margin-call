import { useState } from "react";
import { ApiProblem } from "./api";
import { WalletProblem } from "./wallet-actions";

const WORDS: Record<string, string> = {
  "bad-phone": "Write the number with its country code, like +91 98765 43210.",
  "number-not-verified": "Our phone provider can’t ring that number yet. A trial account with it only rings numbers verified in advance.",
  "call-failed": "The call didn’t go through. Check the number and try again.",
  "bet-failed": "That bet didn’t go through. Its market may have just moved or closed, so try again.",
  "too-many": "That was a lot in a short time. Wait a little, then try again.",
  "too-many-calls": "That’s as many times as we may ring this phone for now. Try again in an hour, or tomorrow if it still says so.",
  "bad-price": "Write the price it should call you at.",
  expired: "That code no longer works. Start again.",
  "bad-signature": "The signature didn’t match. Try again, or use another wallet.",
  "no-line": "That phone has been removed. Reload the page.",
  "no-minutes": "The free minutes for this phone are used up.",
  "full-today": "All of today’s free calls have been used. Try again tomorrow, or call from this page.",
  "signed-out": "You’ve been signed out. Reload the page and sign in again.",
  "not-signed-in": "Sign in with a wallet or Google first.",
  "sign-in-again": "To protect your phone number, sign in with Google once more, then try again.",
  "too-many-alerts": "That’s as many alerts as it can keep. Remove one first.",
  "no-account": "That wallet has no Phoenix account.",
  "bad-settings": "Those settings don’t fit together. Reload the page and try again.",
  "not-set-up": "Phone calls aren’t switched on here yet.",
};

export function explain(error: unknown): string {
  if (error instanceof WalletProblem) return error.message;
  if (!(error instanceof ApiProblem)) return "Something went wrong on this page. Reload it and try again.";
  return WORDS[error.code] ?? "Our server isn’t answering. Try again in a minute.";
}

const IDLE = { busy: false, problem: null, code: null };

/** Runs one thing at a time, and turns whatever goes wrong into a sentence. */
export function useTask() {
  const [state, setState] = useState<{ busy: boolean; problem: string | null; code: string | null }>(IDLE);
  const run = async (task: () => Promise<void>) => {
    setState({ ...IDLE, busy: true });
    try {
      await task();
      setState(IDLE);
    } catch (error) {
      setState({ busy: false, problem: explain(error), code: error instanceof ApiProblem ? error.code : null });
    }
  };
  return { ...state, run };
}
