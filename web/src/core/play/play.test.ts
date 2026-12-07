import { describe, expect, it } from "vitest";
import type { Quote } from "../types";
import { buy, liquidateIfDue, newPlayAccount, playFacts, reduce, START_USD, type PlayAccount } from "./account";
import { mostToAdd, outlook } from "./margin";

const NOW = 1_796_623_000_000;
const sol: Quote = { symbol: "SOL", spoken: "SOL", assetId: 0, price: 60, maxLeverage: 25, maintenance: 0.02, fee: 0.00035, decimals: 2 };
const btc: Quote = { symbol: "BTC", spoken: "bitcoin", assetId: 1, price: 90_000, maxLeverage: 40, maintenance: 0.0125, fee: 0.00035, decimals: 4 };
const at = (price: number) => [{ ...sol, price }, btc];
const facts = (account: PlayAccount, quotes = [sol, btc]) => playFacts(account, quotes, "me", NOW);
const order = (account: PlayAccount, symbol: string, side: "long" | "short", size: number, quotes = [sol, btc]) => buy(account, quotes, { symbol, side, size, by: "call" }, NOW);

describe("a play account", () => {
  it("starts with play money and the markets it can buy", () => {
    expect(facts(newPlayAccount())).toMatchObject({ source: "play", equityUsd: START_USD, positions: [], markets: [sol, btc] });
  });

  it("makes and loses money like a perp, and pays the fee", () => {
    const account = order(newPlayAccount(), "SOL", "long", 50)!;
    expect(facts(account).equityUsd).toBeCloseTo(1_000 - 3_000 * 0.00035, 6);
    expect(facts(account, at(66)).pnlUsd).toBeCloseTo(300, 6);
    const short = order(newPlayAccount(), "SOL", "short", 50)!;
    expect(facts(short, at(66)).pnlUsd).toBeCloseTo(-300, 6);
  });

  it("averages the entry when adding, and keeps it when cutting", () => {
    const more = order(order(newPlayAccount(), "SOL", "long", 10)!, "SOL", "long", 30, at(64))!;
    expect(more.positions.SOL).toEqual({ size: 40, entry: 63 });
    const half = reduce(more, at(70), "SOL", 5_000, "call", NOW)!;
    expect(half.positions.SOL).toEqual({ size: 20, entry: 63 });
    expect(half.trades[0]).toMatchObject({ change: -20, price: 70, by: "call" });
    expect(half.trades[0].resultUsd).toBeCloseTo(140 - 1_400 * 0.00035, 6);
    const closed = reduce(half, at(70), "SOL", 10_000, "call", NOW)!;
    expect(closed.positions).toEqual({});
    expect(closed.cashUsd).toBeCloseTo(1_000 + 280 - (600 + 1_920 + 2_800) * 0.00035, 6);
  });

  it("is liquidated exactly where it says", () => {
    for (const side of ["long", "short"] as const) {
      const account = order(order(newPlayAccount(), "SOL", side, 100)!, "BTC", "long", 0.01)!;
      const { liquidationPrice } = facts(account).positions.find(({ symbol }) => symbol === "SOL")!;
      const step = side === "long" ? 0.01 : -0.01;
      expect(liquidateIfDue(account, at(liquidationPrice! + step), NOW)).toBe(account);
      const gone = liquidateIfDue(account, at(liquidationPrice! - step), NOW);
      expect(gone.positions).toEqual({});
      expect(gone.trades.map(({ by }) => by).slice(0, 2)).toEqual(["liquidation", "liquidation"]);
      expect(gone.cashUsd).toBeGreaterThanOrEqual(0);
      expect(gone.cashUsd).toBeLessThan(facts(account, at(liquidationPrice!)).equityUsd);
    }
  });

  it("says before a trade what the account will look like after it", () => {
    const account = order(newPlayAccount(), "SOL", "long", 40)!;
    const before = outlook(facts(account), sol, "long", 35);
    const [after] = facts(order(account, "SOL", "long", 35)!).positions;
    expect(before.size).toBe(after.size);
    expect(before.liquidationPrice).toBeCloseTo(after.liquidationPrice!, 6);
    expect(before.distancePct).toBeCloseTo(after.distancePct!, 6);
  });

  it("carries no more than Phoenix's leverage allows", () => {
    const most = mostToAdd(facts(newPlayAccount()), sol);
    expect((most * 60) / START_USD).toBeGreaterThan(24.5);
    const full = order(newPlayAccount(), "SOL", "long", most)!;
    expect(liquidateIfDue(full, [sol, btc], NOW)).toBe(full);
    expect(order(newPlayAccount(), "SOL", "long", most + 0.01)).toBeNull();
    expect(order(full, "BTC", "long", 0.001)).toBeNull();
  });

  it("refuses the opposite side, unknown markets and silly sizes", () => {
    const long = order(newPlayAccount(), "SOL", "long", 10)!;
    expect(order(long, "SOL", "short", 5)).toBeNull();
    for (const size of [0, -1, NaN, Infinity, 0.001]) expect([size, order(long, "SOL", "long", size)]).toEqual([size, null]);
    expect(order(long, "PEPE", "long", 1)).toBeNull();
    for (const bps of [0, -1, 10_001, NaN]) expect(reduce(long, [sol], "SOL", bps, "call", NOW)).toBeNull();
    expect(reduce(long, [sol], "BTC", 5_000, "call", NOW)).toBeNull();
  });

  it("can pretend that the market crashes, for this account only", () => {
    const account = { ...order(newPlayAccount(), "SOL", "long", 100)!, pretendPct: -10 };
    expect(facts(account)).toMatchObject({ positions: [{ markPrice: 54 }], markets: [{ price: 54 }, { price: 81_000 }] });
    expect(reduce(account, [sol, btc], "SOL", 10_000, "call", NOW)!.trades[0].price).toBe(54);
  });
});
