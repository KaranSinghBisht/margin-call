import type { AccountFacts } from "@/core";

/** Stands in for a wallet address, for people without a Phoenix account. */
export const PRACTICE = "practice";

export type MissingReason = "no-account" | "bad-address" | "unavailable";
export type AccountState =
  | { status: "loading" }
  /** `stale` means the last refresh failed and these are the numbers from before. */
  | { status: "ready"; facts: AccountFacts; stale: boolean }
  | { status: "missing"; reason: MissingReason };
