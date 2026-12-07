import { describe, expect, it } from "vitest";
import { playFacts } from "@/core";
import { canSink, enoughToSink, firstStake } from "./risk";

const SOL = { symbol: "SOL", assetId: 0, spoken: "SOL", price: 60, decimals: 2, maxLeverage: 25, maintenance: 0.02, fee: 0.00035 };
const view = (positions: Record<string, { size: number; entry: number }>, pretendPct = 0) => ({
  pretendPct, facts: playFacts({ cashUsd: 1_000, positions, trades: [], pretendPct, holdUntil: 0 }, [SOL], "someone", 0),
});

describe("the crash slider", () => {
  it("can't sink $100 at 5x, which the whole account backs", () => {
    expect(canSink(view({ SOL: { size: 8.3, entry: 60 } }), 5)).toBe(false);
    expect(canSink(view({ SOL: { size: 8.3, entry: 60 } }, -23.5), 5)).toBe(false);
  });

  it("can sink what the ticket suggests first, and what making it bigger leads to", () => {
    const stake = firstStake(view({}).facts);
    expect(stake).toBe(800);
    expect(canSink(view({ SOL: { size: (stake * 5) / 60, entry: 60 } }), 5)).toBe(true);
    for (const size of [8.3, -8.3]) {
      const small = view({ SOL: { size, entry: 60 } });
      const more = enoughToSink(small.facts)!;
      expect(more).toMatchObject({ symbol: "SOL", side: size > 0 ? "long" : "short" });
      expect(canSink(view({ SOL: { size: size + Math.sign(size) * more.size, entry: 60 } }), 5)).toBe(true);
    }
  });

  it("suggests little once something is open, and nothing that the account can't carry", () => {
    expect(firstStake(view({ SOL: { size: 8.3, entry: 60 } }).facts)).toBe(100);
    expect(enoughToSink(view({ SOL: { size: 70, entry: 60 } }).facts)).toBeNull();
    expect(enoughToSink(view({}).facts)).toBeNull();
  });
});
