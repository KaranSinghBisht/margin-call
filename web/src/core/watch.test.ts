import { describe, expect, it } from "vitest";
import { CALL_TIMEOUT_MS, IDLE, PICKED_UP_MS, QUIET_MS, RETRY_AFTER_MS, RING_TIMEOUT_MS, TALKING_MS, joinCall, notPlaced, stepWatch } from "./watch";
import type { CallReport, Danger, Outcome, WatchInput, WatchState } from "./watch";

const T = 1_796_300_000_000;
const sol = (distancePct: number): Danger => ({ symbol: "SOL", distancePct, account: 0 });
const eth = (distancePct: number): Danger => ({ symbol: "ETH (isolated 1)", distancePct, account: 1 });
/** What a pass sees. Anything inside 5% is in danger, closest first. */
const sees = (...positions: Danger[]) => ({
  distances: Object.fromEntries([...positions].reverse().map(({ account, distancePct }) => [account, distancePct])),
  dangers: positions.filter(({ distancePct }) => distancePct <= 5),
});
const near = (distancePct: number) => sees(sol(distancePct));
const quiet = (pct: number | null, until = T + QUIET_MS): WatchState => ({ phase: "quiet", told: { 0: { pct, until } } });
const step = (state: WatchState, change: Partial<WatchInput> = {}) =>
  stepWatch({ state, now: T, ...near(4.9), call: null, backstop: null, ...change });

const ringing = (tries = 1) => ({ phase: "ringing" as const, callId: "call", tries, rung: [0], placedAt: T, symbol: "SOL", account: 0, told: {} });
const report = (change: Partial<CallReport> = {}): CallReport => ({ answeredAt: T + 5_000, talking: true, engaged: true, outcomes: {}, endedAt: null, ...change });
const ended = (change: Partial<CallReport> = {}) => report({ endedAt: T + 40_000, ...change });
const held = (holdMinutes = 20, account = 0) => ({ outcomes: { [account]: { holdMinutes } } });
const cut = (result: Outcome["cut"], account = 0) => ({ outcomes: { [account]: { cut: result } } });
const NOTHING = { kind: "none" };

describe("ringing", () => {
  it("rings once when a position enters the call line", () => {
    const first = step(IDLE);
    expect(first).toEqual({ state: { ...ringing(), callId: "" }, decision: { kind: "ring", symbol: "SOL", tries: 1, urgent: true } });
    expect(step(first.state, { now: T + 15_000 }).decision).toEqual(NOTHING);
  });

  it("stays quiet while nothing is in danger", () => {
    expect(step(IDLE, near(8))).toEqual({ state: IDLE, decision: NOTHING });
    expect(step(IDLE, sees())).toEqual({ state: IDLE, decision: NOTHING });
  });
});

describe("a missed call", () => {
  it.each([
    ["nobody answered", { call: ended({ answeredAt: null, engaged: false }), now: T + 40_000 }],
    ["voicemail picked up", { call: ended({ engaged: false }), now: T + 40_000 }],
    ["no report ever came", { call: null, now: T + RING_TIMEOUT_MS + 1 }],
  ])("rings again after 60 seconds: %s", (_, change) => {
    const missed = step(ringing(), change);
    expect(missed).toEqual({ state: { phase: "missed", tries: 1, rung: [0], ringAgainAt: change.now + RETRY_AFTER_MS, told: {} }, decision: NOTHING });
    expect(step(missed.state, { now: change.now + RETRY_AFTER_MS - 1 }).decision).toEqual(NOTHING);
    expect(step(missed.state, { now: change.now + RETRY_AFTER_MS }).decision).toMatchObject({ kind: "ring", symbol: "SOL", tries: 2 });
  });

  it("gives up after three tries and goes quiet", () => {
    const state = step(ringing(3), { call: ended({ engaged: false }) }).state;
    expect(state).toEqual(quiet(4.9));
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
  it.each([
    ["they cut it", cut("done")],
    ["they held it", held()],
    ["they only talked", {}],
    ["the guard clearly refused the cut", cut(null)],
  ])("is quiet for 30 minutes: %s", (_, change) => {
    const { state, decision } = step(ringing(), { call: ended(change) });
    expect(decision).toEqual(NOTHING);
    expect(state).toEqual(quiet(4.9));
    expect(step(state, { ...near(4), now: T + 60_000 }).decision).toEqual(NOTHING);
    expect(step(state, { now: T + QUIET_MS }).decision).toMatchObject({ kind: "ring" });
  });

  it("looks again straight away when nobody knows whether the cut went through", () => {
    const { state } = step(ringing(), { call: report(cut("unsure")), now: T + CALL_TIMEOUT_MS + 1 });
    expect(state).toMatchObject({ phase: "ringing", tries: 1, callId: "" });
  });

  it("keeps a longer hold for as long as it promised", () => {
    const until = (holdMinutes: number) => step(ringing(), { call: ended(held(holdMinutes)) }).state;
    expect(until(60)).toEqual(quiet(4.9, T + 60 * 60_000));
    expect(until(10)).toEqual(quiet(4.9));
  });

  it("rings early once the distance falls by another third", () => {
    const { state } = step(ringing(), { call: ended(held()), ...near(4.5) });
    expect(step(state, { ...near(3.01), now: T + 60_000 }).decision).toEqual(NOTHING);
    expect(step(state, { ...near(3), now: T + 60_000 }).decision).toMatchObject({ kind: "ring", tries: 1 });
  });

  it("measures from where the cut left it, even outside the call line", () => {
    const { state } = step(ringing(), { call: ended(cut("done")), ...near(13) });
    expect(state).toEqual(quiet(13));
    expect(step(state, { ...near(4.9), now: T + 60_000 }).decision).toMatchObject({ kind: "ring" });
    const justOutside = step(ringing(), { call: ended(cut("done")), ...near(5.5) }).state;
    expect(step(justOutside, { ...near(4.9), now: T + 60_000 }).decision).toEqual(NOTHING);
  });

  it("looks again straight away when the result of a cut isn't known", () => {
    expect(step(ringing(), { call: ended(cut("unsure")) }).decision).toEqual({ kind: "ring", symbol: "SOL", tries: 1, urgent: false });
    expect(step(ringing(), { call: ended(cut("unsure")), ...near(13) })).toEqual({ state: quiet(13, T), decision: NOTHING });
  });

  it("believes a hold or a cut even if nothing else sounded like a person", () => {
    expect(step(ringing(), { call: ended({ engaged: false, ...held() }) }).state.phase).toBe("quiet");
    expect(step(ringing(), { call: ended({ engaged: false, ...cut("done") }) }).state.phase).toBe("quiet");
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
  const onHold = () => step(ringing(), { call: ended(held(60)), ...near(4.5) }).state;
  const HOLD = { pct: 4.5, until: T + 60 * 60_000 };
  const answered = (state: WatchState, now: number, seen = sees(eth(3.05), sol(3.1))) => step({ ...state, callId: "second" } as WatchState, { ...seen, now, call: ended() }).state;

  it("rings although the first one is on hold, and keeps that hold afterwards", () => {
    const both = { ...sees(eth(3.1), sol(4.5)), now: T + 60_000 };
    const { state, decision } = step(onHold(), both);
    expect(decision).toEqual({ kind: "ring", symbol: "ETH (isolated 1)", tries: 1, urgent: true });
    const after = answered(state, T + 60_000, sees(eth(3.1), sol(4.5)));
    expect(after).toEqual({ phase: "quiet", told: { 0: HOLD, 1: { pct: 3.1, until: T + 60_000 + QUIET_MS } } });
    expect(step(after, { ...both, now: T + 120_000 }).decision).toEqual(NOTHING);
  });

  it("rings even when it's further away than the first", () => {
    expect(step(onHold(), { ...sees(sol(4.4), eth(4.8)), now: T + 60_000 }).decision).toMatchObject({ symbol: "ETH (isolated 1)" });
  });

  it("doesn't move the line that was promised for the first", () => {
    const now = T + 60_000;
    const drifted = sees(eth(3.05), sol(3.1));
    const rung = step(onHold(), { ...drifted, now }).state;
    const missed = { ...rung, tries: 3 } as WatchState;
    for (const after of [answered(rung, now), step(missed, { ...drifted, now: now + RING_TIMEOUT_MS + 1 }).state]) {
      expect(after.told[0]).toEqual(HOLD);
      expect(step(after, { ...sees(sol(3), eth(3.05)), now: now + 120_000 }).decision).toMatchObject({ kind: "ring", symbol: "SOL", urgent: true });
    }
  });

  it("leaves the hold alone while it tries again", () => {
    const both = { ...sees(sol(4.4), eth(4.8)), now: T + 60_000 };
    const rung = step(onHold(), both).state;
    const missed = step(rung, { ...both, call: ended({ answeredAt: null, engaged: false }) }).state;
    const again = T + 60_000 + RETRY_AFTER_MS;
    expect(step(missed, { ...both, now: again }).decision).toMatchObject({ kind: "ring", symbol: "ETH (isolated 1)", tries: 2 });
    expect(step(missed, { ...near(4.4), now: again }).decision).toEqual(NOTHING);
    expect(step(missed, { ...near(3), now: again }).decision).toMatchObject({ kind: "ring", symbol: "SOL" });
  });

  it("isn't another position in the same account, because those go together", () => {
    expect(step(onHold(), { ...sees({ ...eth(4.4), account: 0 }, sol(4.5)), now: T + 60_000 }).decision).toEqual(NOTHING);
  });

  it("keeps a hold when a cut in the other account follows in the same call", () => {
    const both = sees(sol(4.5), eth(4.8));
    const after = (result: Outcome["cut"]) => step(ringing(), { ...both, call: ended({ outcomes: { 0: { holdMinutes: 60 }, 1: { cut: result } } }) });
    expect(after("done")).toEqual({ state: { phase: "quiet", told: { 0: HOLD, 1: { pct: 4.8, until: T + QUIET_MS } } }, decision: NOTHING });
    expect(after("unsure")).toMatchObject({ state: { told: { 0: HOLD } }, decision: { kind: "ring", symbol: "ETH (isolated 1)" } });
  });

  it("gets its own three tries, and two that take turns still end", () => {
    const missedSol: WatchState = { phase: "missed", tries: 2, rung: [0], ringAgainAt: T, told: {} };
    expect(step(missedSol, sees(eth(4.8))).decision).toMatchObject({ kind: "ring", symbol: "ETH (isolated 1)", tries: 1 });
    let state = IDLE;
    let rings = 0;
    for (let now = T, turn = 0; now < T + QUIET_MS; now += 15_000, turn++) {
      const next = step(state, { ...(turn % 2 ? sees(sol(4.7), eth(4.8)) : sees(eth(4.7), sol(4.8))), now });
      if (next.decision.kind === "ring") rings++;
      state = next.state;
    }
    expect(rings).toBeLessThanOrEqual(6);
  });
});

describe("a call that couldn't be placed", () => {
  it("doesn't use up a try", () => {
    const state = notPlaced(ringing(), T);
    expect(step(state, { now: T + RETRY_AFTER_MS - 1 }).decision).toEqual(NOTHING);
    expect(step(state, { now: T + RETRY_AFTER_MS }).decision).toMatchObject({ kind: "ring", tries: 1 });
  });
});

describe("an urgent call", () => {
  it("is one they haven't heard, or one that got much closer, also after the quiet is over", () => {
    const later = T + 5 * 3600_000;
    const urgent = (state: WatchState, pct: number, now = later) => step(state, { ...near(pct), now }).decision;
    expect(urgent(IDLE, 4.5)).toMatchObject({ kind: "ring", urgent: true });
    expect(urgent(quiet(4.5), 4)).toMatchObject({ kind: "ring", urgent: false });
    expect(urgent(quiet(4.5), 3)).toMatchObject({ kind: "ring", urgent: true });
    expect(urgent(quiet(4.5), 4, T + QUIET_MS + 24 * 3600_000)).toMatchObject({ kind: "ring", urgent: true });
  });
});

describe("the backstop", () => {
  const backstop = { symbol: "SOL", account: 0 };
  const acts = { kind: "backstop", symbol: "SOL" };
  const toldLater = { 0: { pct: null, until: T + QUIET_MS } };

  it("acts whenever the guard allows it, and leaves a call or a retry in place", () => {
    for (const state of [IDLE, ringing(), { phase: "missed", tries: 2, rung: [0], ringAgainAt: T + 1, told: {} }, quiet(4, T + 1)] as WatchState[]) {
      expect(step(state, { ...near(1.9), backstop })).toEqual({ state: { ...state, told: toldLater }, decision: acts });
    }
  });

  it("then measures from the next reading", () => {
    const { state } = step(IDLE, { ...near(1.9), backstop });
    const next = step(state, { ...near(9), now: T + 15_000 });
    expect(next).toEqual({ state: quiet(9), decision: NOTHING });
    expect(step(next.state, { ...near(4.9), now: T + 30_000 }).decision).toMatchObject({ kind: "ring" });
  });

  it("doesn't ring again about what it has just cut when that call ends", () => {
    const { state } = step(ringing(), { ...near(1.9), backstop });
    const missed = step(state, { ...near(4.8), now: T + RING_TIMEOUT_MS + 1 }).state;
    expect(step(missed, { ...near(4.8), now: T + RING_TIMEOUT_MS + RETRY_AFTER_MS + 2 }).decision).toEqual(NOTHING);
  });

  it("still rings about an account nobody has heard of, and keeps a hold on another", () => {
    const cutsEth = { symbol: "ETH (isolated 1)", account: 1 };
    const hold = { pct: 4.5, until: T + 60 * 60_000 };
    const fresh = step(IDLE, { ...sees(eth(1.9), sol(4.2)), backstop: cutsEth }).state;
    expect(step(fresh, { ...sees(sol(4.2), eth(9)), now: T + 15_000 }).decision).toMatchObject({ kind: "ring", symbol: "SOL" });
    const kept = step({ phase: "quiet", told: { 0: hold } }, { ...sees(eth(1.9), sol(4.2)), backstop: cutsEth }).state;
    expect(kept.told[0]).toEqual(hold);
    expect(step(kept, { ...sees(sol(4.2), eth(9)), now: T + 15_000 }).decision).toEqual(NOTHING);
  });

  it("doesn't wait for a call that is about another account", () => {
    const cutsEth = { symbol: "ETH (isolated 1)", account: 1 };
    const talking = { ...sees(eth(1.9), sol(1.9)), now: T + 1_000, call: report({ answeredAt: T }) };
    expect(step(ringing(), { ...talking, backstop: cutsEth }).decision).toEqual({ kind: "backstop", symbol: cutsEth.symbol });
    expect(step(ringing(), { ...talking, backstop }).decision).toEqual(NOTHING);
  });

  it("waits a moment after a pickup, longer if there's a voice, then acts anyway", () => {
    const at = (ms: number, change: Partial<CallReport>) => step(ringing(), { ...near(1.9), backstop, now: T + ms, call: report({ answeredAt: T, ...change }) }).decision;
    expect(at(PICKED_UP_MS - 1, { talking: false, engaged: false })).toEqual(NOTHING);
    expect(at(PICKED_UP_MS, { talking: false, engaged: false })).toEqual(acts);
    expect(at(TALKING_MS - 1, { engaged: false })).toEqual(NOTHING);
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
    expect(step(chat, change).decision).toMatchObject({ kind: "ring", symbol: "SOL", tries: 1 });
  });

  it("leaves an hour's hold as it was", () => {
    const hold = quiet(4.9, T + 50 * 60_000);
    expect(step(joinCall(hold, other), { ...near(5.5), call: ended() }).state).toEqual(hold);
    const inDanger = joinCall(joinCall(hold, other), { ...other, symbol: "SOL", account: 0, chat: false });
    expect(step(inDanger, { call: ended() }).state).toEqual(hold);
  });

  it("doesn't use up a try when someone rings in after a miss but doesn't pick up", () => {
    const missed = step(ringing(2), { call: ended({ engaged: false }) }).state;
    const calledBack = joinCall(missed, { ...other, symbol: "SOL", account: 0, chat: false });
    expect(step(calledBack, { call: ended({ engaged: false }) }).state).toEqual(missed);
  });

  it("counts for the account they act on or hold, and no other", () => {
    expect(step(chat, { ...near(6), call: ended(held(60)) }).state).toEqual(quiet(6, T + 60 * 60_000));
    expect(step(chat, { ...sees(sol(6), eth(7)), call: ended(cut("done")) }).state).toEqual(quiet(6));
  });
});
