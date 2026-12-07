import { describe, expect, it } from "vitest";
import { btcShort, solLong } from "../testFacts";
import { distanceAt, resolveTarget, whatIf } from "./whatIf";

describe("what if, for a long", () => {
  it("gains when the price rises", () => {
    const up = whatIf(solLong, 75);
    expect(up.pnlUsd).toBeCloseTo((75 - 71.25) * 56, 2);
    expect(up.changeUsd).toBeCloseTo((75 - 66.91) * 56, 2);
    expect(up).toMatchObject({ liquidated: false });
    expect(up.distancePct).toBeCloseTo(((75 - 63.59) / 75) * 100, 6);
  });

  it("is liquidated at or below its liquidation price", () => {
    expect(whatIf(solLong, 63.6).liquidated).toBe(false);
    expect(whatIf(solLong, 63.59)).toMatchObject({ liquidated: true, distancePct: null });
    expect(whatIf(solLong, 10).liquidated).toBe(true);
    expect(whatIf(solLong, 0).liquidated).toBe(true);
  });
});

describe("what if, for a short", () => {
  it("gains when the price falls", () => {
    const down = whatIf(btcShort, 90_000);
    expect(down.pnlUsd).toBeCloseTo((98_000 - 90_000) * 0.5, 2);
    expect(down.changeUsd).toBeCloseTo((97_124 - 90_000) * 0.5, 2);
    expect(down.liquidated).toBe(false);
  });

  it("is liquidated at or above its liquidation price", () => {
    expect(whatIf(btcShort, 109_999).liquidated).toBe(false);
    expect(whatIf(btcShort, 110_000).liquidated).toBe(true);
    expect(whatIf(btcShort, 200_000).liquidated).toBe(true);
    expect(whatIf(btcShort, 0).liquidated).toBe(false);
  });
});

it("has no distance without a liquidation price", () => {
  expect(distanceAt({ ...solLong, liquidationPrice: null }, 60)).toBeNull();
  expect(whatIf({ ...solLong, liquidationPrice: null }, 1)).toMatchObject({ liquidated: false, distancePct: null });
});

describe("resolveTarget", () => {
  it("moves from the current price", () => {
    expect(resolveTarget(solLong, { by: "percent", percent: -10 })).toBeCloseTo(60.219, 3);
    expect(resolveTarget(solLong, { by: "dollars", dollars: -5 })).toBeCloseTo(61.91, 6);
    expect(resolveTarget(solLong, { by: "percent", percent: -150 })).toBe(0);
  });

  it("knows which way is against you", () => {
    expect(resolveTarget(solLong, { by: "against", percent: 10 })).toBeLessThan(solLong.markPrice);
    expect(resolveTarget(btcShort, { by: "against", percent: 10 })).toBeGreaterThan(btcShort.markPrice);
  });

  it("hears ninety as ninety thousand when that's the only sensible price", () => {
    expect(resolveTarget(btcShort, { by: "price", price: 90 })).toBe(90_000);
    expect(resolveTarget(btcShort, { by: "price", price: 90_000 })).toBe(90_000);
    expect(resolveTarget(solLong, { by: "price", price: 60 })).toBe(60);
    expect(resolveTarget(solLong, { by: "price", price: 1 })).toBe(1);
  });
});
