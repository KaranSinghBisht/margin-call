import { describe, expect, it } from "vitest";
import { CALL_TIMEOUT_MS, IDLE, PICKED_UP_MS, QUIET_MS, RETRY_AFTER_MS, RING_TIMEOUT_MS, TALKING_MS, joinCall, notPlaced, stepWatch } from "./watch";
import type { CallReport, Danger, WatchInput, WatchState } from "./watch";

const T = 1_796_300_000_000;
const sol = (distancePct: number): Danger => ({ symbol: "SOL", distancePct, account: 0 });
const eth = (distancePct: number): Danger => ({ symbol: "ETH (isolated 1)", distancePct, account: 1 });
const near = (distancePct: number) => ({ nearestPct: distancePct, dangers: distancePct <= 5 ? [sol(distancePct)] : [] });
const step = (state: WatchState, change: Partial<WatchInput> = {}) =>
  stepWatch({ state, now: T, ...near(4.9), call: null, backstop: null, ...change });

const ringing = (tries = 1): WatchState => ({ phase: "ringing", callId: "call", tries, placedAt: T, symbol: "SOL", account: 0 });
const report = (change: Partial<CallReport> = {}): CallReport => ({ answeredAt: T + 5_000, engaged: true, outcome: null, endedAt: null, ...change });
const ended = (change: Partial<CallReport> = {}) => report({ endedAt: T + 40_000, ...change });
const NOTHING = { kind: "none" };

describe("ringing", () => {
  it("rings once when a position enters the call line", () => {
    const first = step(IDLE);
    expect(first).toEqual({ state: { ...ringing(), callId: "" }, decision: { kind: "ring", symbol: "SOL", tries: 1 } });
    expect(step(first.state, { now: T + 15_000 }).decision).toEqual(NOTHING);
  });

  it("stays quiet while nothing is in danger", () => {
    expect(step(IDLE, near(8))).toEqual({ state: IDLE, decision: NOTHING });
    expect(step(IDLE, { nearestPct: null, dangers: [] })).toEqual({ state: IDLE, decision: NOTHING });
  });
});

describe("a missed call", () => {
  it.each([
    ["nobody answered", { call: ended({ answeredAt: null, engaged: false }), now: T + 40_000 }],
    ["voicemail picked up", { call: ended({ engaged: false }), now: T + 40_000 }],
    ["no report ever came", { call: null, now: T + RING_TIMEOUT_MS + 1 }],
  ])("rings again after 60 seconds: %s", (_, change) => {
    const missed = step(ringing(), change);
    expect(missed).toEqual({ state: { phase: "missed", tries: 1, ringAgainAt: change.now + RETRY_AFTER_MS }, decision: NOTHING });
    expect(step(missed.state, { now: change.now + RETRY_AFTER_MS - 1 }).decision).toEqual(NOTHING);
    expect(step(missed.state, { now: change.now + RETRY_AFTER_MS }).decision).toEqual({ kind: "ring", symbol: "SOL", tries: 2 });
  });

  it("gives up after three tries and goes quiet", () => {
    const state = step(ringing(3), { call: ended({ engaged: false }) }).state;
    expect(state).toEqual({ phase: "quiet", until: T + QUIET_MS, baselinePct: 4.9, known: [0] });
    expect(step(state, { now: T + QUIET_MS - 1 }).decision).toEqual(NOTHING);
    expect(step(state, { now: T + QUIET_MS }).decision).toMatchObject({ kind: "ring", tries: 1 });
  });

  it("doesn't start counting again when the price hovers around the line", () => {
    const missed = step(ringing(2), { call: ended({ engaged: false }) }).state;
    const recovered = step(missed, { ...near(5.1), now: T + 30_000 }).state;
    expect(recovered).toEqual(missed);
    expect(step(recovered, { now: T + RETRY_AFTER_MS }).decision).toMatchObject({ kind: "ring", tries: 3 });
    expect(step(missed, { ...near(9), now: T + RETRY_AFTER_MS + QUIET_MS + 1 }).state).toEqual(IDLE);
  });
});

describe("after a finished call", () => {
  it.each(["acted", "held", null] as const)("is quiet for 30 minutes: %s", (outcome) => {
    const { state, decision } = step(ringing(), { call: ended({ outcome }) });
    expect(decision).toEqual(NOTHING);
    expect(state).toEqual({ phase: "quiet", until: T + QUIET_MS, baselinePct: 4.9, known: [0] });
    expect(step(state, { ...near(4), now: T + 60_000 }).decision).toEqual(NOTHING);
    expect(step(state, { now: T + QUIET_MS }).decision).toMatchObject({ kind: "ring" });
  });

  it("looks again straight away when nobody knows whether the cut went through", () => {
    const { state } = step(ringing(), { call: report({ outcome: "unsure" }), now: T + CALL_TIMEOUT_MS + 1 });
    expect(state).toMatchObject({ phase: "ringing", tries: 1, callId: "" });
  });

  it("keeps a longer hold for as long as it promised", () => {
    const until = (holdMinutes: number) => step(ringing(), { call: ended({ outcome: "held", holdMinutes }) }).state;
    expect(until(60)).toMatchObject({ phase: "quiet", until: T + 60 * 60_000 });
    expect(until(10)).toMatchObject({ phase: "quiet", until: T + QUIET_MS });
  });

  it("rings early once the distance falls by another third", () => {
    const { state } = step(ringing(), { call: ended({ outcome: "held" }), ...near(4.5) });
    expect(step(state, { ...near(3.01), now: T + 60_000 }).decision).toEqual(NOTHING);
    expect(step(state, { ...near(3), now: T + 60_000 }).decision).toMatchObject({ kind: "ring", tries: 1 });
  });

  it("measures from where the cut left it, even outside the call line", () => {
    const { state } = step(ringing(), { call: ended({ outcome: "acted" }), ...near(13) });
    expect(state).toMatchObject({ baselinePct: 13 });
    expect(step(state, { ...near(4.9), now: T + 60_000 }).decision).toMatchObject({ kind: "ring" });
    const justOutside = step(ringing(), { call: ended({ outcome: "acted" }), ...near(5.5) }).state;
    expect(step(justOutside, { ...near(4.9), now: T + 60_000 }).decision).toEqual(NOTHING);
  });

  it("looks again straight away when the result of a cut isn't known", () => {
    expect(step(ringing(), { call: ended({ outcome: "unsure" }) }).decision).toMatchObject({ kind: "ring", tries: 1 });
    expect(step(ringing(), { call: ended({ outcome: "unsure" }), ...near(13) })).toEqual({ state: IDLE, decision: NOTHING });
  });

  it("believes a hold or a cut even if nothing else sounded like a person", () => {
    expect(step(ringing(), { call: ended({ engaged: false, outcome: "held" }) }).state.phase).toBe("quiet");
    expect(step(ringing(), { call: ended({ engaged: false, outcome: "acted" }) }).state.phase).toBe("quiet");
  });

  it("doesn't take a machine for a person when the end is never reported", () => {
    expect(step(ringing(), { call: report({ engaged: false }), now: T + CALL_TIMEOUT_MS + 1 }).state.phase).toBe("missed");
  });

  it("doesn't wait forever for a call that never reports its end", () => {
    expect(step(ringing(), { call: report(), now: T + CALL_TIMEOUT_MS }).state.phase).toBe("ringing");
    expect(step(ringing(), { call: report(), now: T + CALL_TIMEOUT_MS + 1 }).state.phase).toBe("quiet");
  });
});

describe("a second account in danger", () => {
  const held = () => step(ringing(), { call: ended({ outcome: "held", holdMinutes: 60 }), ...near(4.5) }).state;

  it("rings although the first one is on hold, and keeps that hold afterwards", () => {
    const both = { nearestPct: 3.1, dangers: [eth(3.1), sol(4.5)], now: T + 60_000 };
    const { state, decision } = step(held(), both);
    expect(decision).toEqual({ kind: "ring", symbol: "ETH (isolated 1)", tries: 1 });
    const after = step({ ...state, callId: "second" } as WatchState, { ...both, call: ended() }).state;
    expect(after).toMatchObject({ phase: "quiet", until: T + 60 * 60_000, known: [0, 1] });
    expect(step(after, { ...both, now: T + 120_000 }).decision).toEqual(NOTHING);
  });

  it("rings even when it's further away than the first", () => {
    expect(step(held(), { nearestPct: 4.4, dangers: [sol(4.4), eth(4.8)], now: T + 60_000 }).decision).toMatchObject({ symbol: "ETH (isolated 1)" });
  });

  it("leaves the hold alone while it tries again", () => {
    const both = { nearestPct: 4.4, dangers: [sol(4.4), eth(4.8)], now: T + 60_000 };
    const rung = step(held(), both).state;
    const missed = step(rung, { ...both, call: ended({ answeredAt: null, engaged: false }) }).state;
    const again = T + 60_000 + RETRY_AFTER_MS;
    expect(step(missed, { ...both, now: again }).decision).toEqual({ kind: "ring", symbol: "ETH (isolated 1)", tries: 2 });
    expect(step(missed, { ...near(4.4), now: again }).decision).toEqual(NOTHING);
    expect(step(missed, { ...near(3), now: again }).decision).toMatchObject({ kind: "ring", symbol: "SOL" });
  });

  it("isn't another position in the same account, because those go together", () => {
    expect(step(held(), { nearestPct: 4.4, dangers: [{ ...eth(4.4), account: 0 }, sol(4.5)], now: T + 60_000 }).decision).toEqual(NOTHING);
  });
});

describe("a call that couldn't be placed", () => {
  it("doesn't use up a try", () => {
    const state = notPlaced(1, T);
    expect(step(state, { now: T + RETRY_AFTER_MS - 1 }).decision).toEqual(NOTHING);
    expect(step(state, { now: T + RETRY_AFTER_MS }).decision).toMatchObject({ kind: "ring", tries: 1 });
  });
});

describe("the backstop", () => {
  const backstop = { symbol: "SOL" };
  const acts = { kind: "backstop", symbol: "SOL" };

  it("acts whenever the guard allows it, also in a quiet period", () => {
    for (const state of [IDLE, ringing(), { phase: "missed", tries: 2, ringAgainAt: T + 1 }, { phase: "quiet", until: T + 1, baselinePct: 4 }] as WatchState[]) {
      expect(step(state, { ...near(1.9), backstop })).toEqual({ state: { phase: "quiet", until: T + QUIET_MS, baselinePct: null }, decision: acts });
    }
  });

  it("then measures from the next reading", () => {
    const { state } = step(IDLE, { ...near(1.9), backstop });
    const next = step(state, { ...near(9), now: T + 15_000 });
    expect(next).toEqual({ state: { phase: "quiet", until: T + QUIET_MS, baselinePct: 9, known: [] }, decision: NOTHING });
    expect(step(next.state, { ...near(4.9), now: T + 30_000 }).decision).toMatchObject({ kind: "ring" });
  });

  it("waits a moment for someone on the line, then acts anyway", () => {
    const at = (ms: number, change: Partial<CallReport>) => step(ringing(), { ...near(1.9), backstop, now: T + ms, call: report({ answeredAt: T, ...change }) }).decision;
    expect(at(PICKED_UP_MS - 1, { engaged: false })).toEqual(NOTHING);
    expect(at(PICKED_UP_MS, { engaged: false })).toEqual(acts);
    expect(at(TALKING_MS - 1, {})).toEqual(NOTHING);
    expect(at(TALKING_MS, {})).toEqual(acts);
    expect(at(1_000, { endedAt: T + 900 })).toEqual(acts);
  });
});

describe("a chat the person asked for", () => {
  const other = { callId: "call", placedAt: T, symbol: "", chat: true };
  const chat = joinCall(IDLE, other);

  it("holds back other calls while it lasts", () => {
    expect(step(chat, { call: report(), now: T + 20_000 })).toEqual({ state: chat, decision: NOTHING });
  });

  it.each([
    ["they hung up", { call: ended() }],
    ["they never answered", { call: ended({ answeredAt: null, engaged: false }) }],
    ["no report ever came", { call: null, now: T + RING_TIMEOUT_MS + 1 }],
  ])("doesn't silence the next warning: %s", (_, change) => {
    expect(step(chat, { ...near(8), ...change })).toEqual({ state: IDLE, decision: NOTHING });
    expect(step(joinCall(ringing(), other), { ...near(8), ...change })).toEqual({ state: IDLE, decision: NOTHING });
    expect(step(chat, change).decision).toEqual({ kind: "ring", symbol: "SOL", tries: 1 });
  });

  it("leaves an hour's hold as it was", () => {
    const hold: WatchState = { phase: "quiet", until: T + 50 * 60_000, baselinePct: 4.9 };
    expect(step(joinCall(hold, other), { ...near(5.5), call: ended() }).state).toEqual(hold);
    const inDanger = joinCall(joinCall(hold, other), { ...other, symbol: "SOL", chat: false });
    expect(step(inDanger, { call: ended() }).state).toMatchObject({ phase: "quiet", until: T + 50 * 60_000 });
  });

  it("doesn't use up a try when someone rings in after a miss but doesn't pick up", () => {
    const missed = step(ringing(2), { call: ended({ engaged: false }) }).state;
    const calledBack = joinCall(missed, { ...other, symbol: "SOL", chat: false });
    expect(step(calledBack, { call: ended({ engaged: false }) }).state).toEqual(missed);
  });

  it("counts like any other call once they act or hold", () => {
    expect(step(chat, { call: ended({ outcome: "held", holdMinutes: 60 }) }).state).toMatchObject({ phase: "quiet", until: T + 60 * 60_000 });
    expect(step(chat, { call: ended({ outcome: "acted" }) }).state).toMatchObject({ phase: "quiet", until: T + QUIET_MS });
  });
});
