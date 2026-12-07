/** A crash that you drag yourself. The account, its margin and every cut come from the same code as the dashboard. */

import { type AccountFacts, buy, liquidateIfDue, newPlayAccount, PLAY_ACT_LINE_PCT, type PlayAccount, playFacts, type Quote, reduce } from "@/core";

export const CALL_LINE_PCT = 5;
export const LOWEST_PCT = -40;
const STEP_PCT = 0.25;
const HALF = 5_000;
const ALL = 10_000;

/** Phoenix's own margin and fee for SOL, at a round price. */
const SOL: Quote = { symbol: "SOL", spoken: "SOL", assetId: 0, price: 70, maxLeverage: 25, maintenance: 0.02, fee: 0.00035, decimals: 2 };
const SIZE = 71;

export type Moment =
  | "safe"
  | "ringing"
  | "halved" // you pressed 1
  | "closed" // you pressed 2
  | "holding" // you pressed 3
  | "guarded" // nobody answered, so the guard cut it
  | "liquidated"; // only after you said hold

export interface Crash {
  account: PlayAccount;
  moment: Moment;
}

export const factsOf = ({ account }: Crash): AccountFacts => playFacts(account, [SOL], "", 0);

export function newCrash(): Crash {
  const account = buy(newPlayAccount(), [SOL], { symbol: "SOL", side: "long", size: SIZE, by: "site" }, 0);
  if (!account) throw new Error("The example position doesn't fit the example account");
  return { account, moment: "safe" };
}

/** Moves the price in small steps, so a quick drag can't jump over the line where it calls. */
export function slide(crash: Crash, toPct: number): Crash {
  const from = crash.account.pretendPct;
  const steps = Math.max(1, Math.ceil(Math.abs(toPct - from) / STEP_PCT));
  let next = crash;
  for (let step = 1; step <= steps; step++) next = settle({ ...next, account: { ...next.account, pretendPct: from + ((toPct - from) * step) / steps } });
  return next;
}

function settle(crash: Crash): Crash {
  const { account, moment } = crash;
  const distance = factsOf(crash).positions[0]?.distancePct;
  if (distance === undefined || distance === null) return crash;
  if (moment === "holding") {
    const after = liquidateIfDue(account, [SOL], 0);
    return after === account ? crash : { account: after, moment: "liquidated" };
  }
  if (distance <= PLAY_ACT_LINE_PCT) return cut(crash, HALF, "guarded");
  if (distance <= CALL_LINE_PCT) return { account, moment: "ringing" };
  return moment === "ringing" ? { account, moment: "safe" } : crash;
}

function cut({ account, moment }: Crash, bps: number, then: Moment): Crash {
  const after = reduce(account, [SOL], "SOL", bps, then === "guarded" ? "guard" : "call", 0);
  return after ? { account: after, moment: then } : { account, moment };
}

/** The keys of the call. They do nothing unless it's ringing. */
export function press(crash: Crash, key: "1" | "2" | "3"): Crash {
  if (crash.moment !== "ringing") return crash;
  if (key === "3") return { ...crash, moment: "holding" };
  return key === "1" ? cut(crash, HALF, "halved") : cut(crash, ALL, "closed");
}
