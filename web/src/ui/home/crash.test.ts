import { describe, expect, it } from "vitest";
import { type Crash, factsOf, LOWEST_PCT, newCrash, press, slide } from "./crash";

const size = (crash: Crash) => factsOf(crash).positions[0]?.size ?? 0;
const distance = (crash: Crash) => factsOf(crash).positions[0]?.distancePct ?? null;

/** Drags until something happens. */
function dragUntil(crash: Crash, moment: Crash["moment"]): Crash {
  for (let pct = crash.account.pretendPct; pct >= LOWEST_PCT; pct -= 0.5) {
    crash = slide(crash, pct);
    if (crash.moment === moment) return crash;
  }
  throw new Error(`never ${moment}`);
}

describe("the crash on the front page", () => {
  it("starts far from liquidation", () => expect(distance(newCrash())).toBeGreaterThan(15));

  it("rings inside 5 percent, and stops if the price recovers", () => {
    const ringing = dragUntil(newCrash(), "ringing");
    expect(distance(ringing)).toBeLessThanOrEqual(5);
    expect(distance(ringing)).toBeGreaterThan(2);
    expect(slide(ringing, 0)).toMatchObject({ moment: "safe" });
  });

  it("sells half on 1, which leaves more room", () => {
    const ringing = dragUntil(newCrash(), "ringing");
    const after = press(ringing, "1");
    expect(size(after)).toBe(size(ringing) / 2);
    expect(distance(after)!).toBeGreaterThan(distance(ringing)! + 2);
  });

  it("closes on 2", () => expect(factsOf(press(dragUntil(newCrash(), "ringing"), "2")).positions).toEqual([]));

  it("lets the guard cut when nobody answers", () => {
    const after = dragUntil(newCrash(), "guarded");
    expect(size(after)).toBe(35.5);
  });

  it("can't be dragged past the guard in one go", () => {
    const after = slide(newCrash(), LOWEST_PCT);
    expect(after.moment).not.toBe("liquidated");
    expect(size(after)).toBeLessThan(71);
  });

  it("does what you say: a hold can end in a liquidation", () => {
    const after = slide(press(dragUntil(newCrash(), "ringing"), "3"), LOWEST_PCT);
    expect(after.moment).toBe("liquidated");
    expect(factsOf(after).equityUsd).toBeLessThan(100);
  });

  it("ignores the keys when it isn't ringing", () => {
    const crash = newCrash();
    expect(press(crash, "2")).toBe(crash);
  });
});
