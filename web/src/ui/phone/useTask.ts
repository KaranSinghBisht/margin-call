import { useState } from "react";
import { ApiProblem } from "./api";
import { WalletProblem } from "./wallet-actions";

const WORDS: Record<string, string> = {
  "bad-phone": "Write the number with its country code, like +91 98765 43210.",
  "number-not-verified": "Our phone provider can’t ring that number yet. While we’re on its trial, it only rings numbers verified in advance.",
  "call-failed": "The call didn’t go through. Check the number and try again.",
  "too-many": "That’s a lot of calls in a short time. Wait a little, then try again.",
  expired: "That took too long, so the code no longer works. Start again.",
  "bad-signature": "The signature didn’t match. Try again, or use another wallet.",
  "no-line": "No phone is connected to that wallet yet.",
  "signed-out": "You’ve been signed out. Reload the page and sign in with your wallet.",
  "no-account": "That wallet has no Phoenix account.",
  "bad-settings": "Those settings don’t fit together. Reload the page and try again.",
  "not-set-up": "Phone calls aren’t switched on here yet.",
};

function explain(error: unknown): string {
  if (error instanceof WalletProblem) return error.message;
  if (!(error instanceof ApiProblem)) return "Something went wrong on this page. Reload it and try again.";
  if (error.code === "wrong-code") return error.triesLeft ? "That’s not the code. Check it and try again." : "That’s not the code, and it was the last try. Start again.";
  return WORDS[error.code] ?? "Our server isn’t answering. Try again in a minute.";
}

/** Runs one thing at a time, and turns whatever goes wrong into a sentence. */
export function useTask() {
  const [state, setState] = useState<{ busy: boolean; problem: string | null }>({ busy: false, problem: null });
  const run = async (task: () => Promise<void>) => {
    setState({ busy: true, problem: null });
    try {
      await task();
      setState({ busy: false, problem: null });
    } catch (error) {
      setState({ busy: false, problem: explain(error) });
    }
  };
  return { ...state, run };
}
