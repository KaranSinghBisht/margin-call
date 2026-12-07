import { useEffect, useState } from "react";
import type { AccountFacts } from "@/core";
import { CALL_AT, factsAt } from "../night/replay";
import { type AccountState, type MissingReason, PRACTICE } from "./account-state";

const REFRESH_MS = 15_000;
const LOADING: AccountState = { status: "loading" };
const PRACTICE_ACCOUNT: AccountState = { status: "ready", facts: factsAt("none", CALL_AT.t, CALL_AT.mark), stale: false };

async function read(wallet: string, signal: AbortSignal): Promise<AccountState> {
  const response = await fetch(`/api/account?wallet=${encodeURIComponent(wallet)}`, { signal, cache: "no-store" });
  const reply = (await response.json()) as { facts: AccountFacts | null; reason?: string };
  if (reply.facts) return { status: "ready", facts: reply.facts, stale: false };
  const known = reply.reason === "no-account" || reply.reason === "bad-address";
  return { status: "missing", reason: known ? (reply.reason as MissingReason) : "unavailable" };
}

/** A failed refresh keeps the last good numbers and says they're old. */
function merge(last: AccountState, next: AccountState): AccountState {
  const failed = next.status === "missing" && next.reason === "unavailable";
  return failed && last.status === "ready" ? { ...last, stale: true } : next;
}

/** A wallet's Phoenix account, refreshed while the page is visible. */
export function useAccount(wallet: string): AccountState {
  const [known, setKnown] = useState<{ wallet: string; account: AccountState }>({ wallet, account: LOADING });

  useEffect(() => {
    if (wallet === PRACTICE) return;
    const controller = new AbortController();
    const refresh = async () => {
      const next = await read(wallet, controller.signal).catch((): AccountState => ({ status: "missing", reason: "unavailable" }));
      if (controller.signal.aborted) return;
      setKnown((last) => ({ wallet, account: merge(last.wallet === wallet ? last.account : LOADING, next) }));
    };
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [wallet]);

  if (wallet === PRACTICE) return PRACTICE_ACCOUNT;
  return known.wallet === wallet ? known.account : LOADING;
}
