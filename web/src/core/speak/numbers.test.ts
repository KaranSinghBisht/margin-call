import { describe, expect, it } from "vitest";
import { numbersIn } from "../hear/numbers";
import { amount, duration, money, percent, price } from "./numbers";

describe("numbers for the ear", () => {
  it.each([
    [355.2, "$355"], [-355.2, "$355"], [1_234, "about $1,200"], [1_200, "$1,200"], [45_678, "about $45,700"], [515_976, "about $516,000"],
    [1_234_567, "about $1.23 million"], [0.4, "40 cents"], [0.01, "1 cent"], [0, "$0"], [1.2, "$1.20"], [3, "$3"], [12.4, "$12"],
  ])("money %d", (value, text) => expect(money(value)).toBe(text));

  it.each([
    [66.91, "66 dollars 91"], [66.05, "66 dollars oh 5"], [66, "66 dollars"], [1.5, "1 dollar 50"], [97_124.3, "$97,124"], [345.6, "346 dollars"],
    [0.605, "60.5 cents"], [0.0123, "1.2 cents"], [0.00001234, "0.0012 cents"], [99.999, "100 dollars"],
  ])("price %d", (value, text) => expect(price(value)).toBe(text));

  it.each([[4.94, "4.9 percent"], [5, "5 percent"], [12.6, "13 percent"], [-6.09, "6.1 percent"], [0.02, "less than 0.1 percent"], [0, "0 percent"]])(
    "percent %d", (value, text) => expect(percent(value)).toBe(text),
  );

  it("amounts and durations", () => {
    expect([amount(28, "SOL"), amount(0.25, "bitcoin"), amount(1234.5, "DOGE"), amount(2_500_000, "BONK"), amount(1500, "XRP")]).toEqual([
      "28 SOL", "0.25 bitcoin", "about 1,230 DOGE", "about 2.5 million BONK", "1,500 XRP",
    ]);
    expect([duration(60), duration(30), duration(1), duration(25)]).toEqual(["an hour", "half an hour", "1 minute", "25 minutes"]);
  });

  it("can be heard back as the same price", () => {
    for (const value of [66.91, 66.05, 71, 97_124, 1.5]) expect(numbersIn(price(value))[0].value).toBe(value);
  });
});
