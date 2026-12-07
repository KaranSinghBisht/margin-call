import { describe, expect, it } from "vitest";
import { numbersIn } from "./numbers";

const heard = (text: string) => numbersIn(text).map(({ value, unit }) => [value, unit]);

describe("numbersIn", () => {
  it.each([
    ["65.50", 65.5, null],
    ["$1,200", 1200, "dollars"],
    ["80k", 80_000, null],
    ["80 thousand", 80_000, null],
    ["1.5 million", 1_500_000, null],
    ["10%", 10, "percent"],
    ["10 percent", 10, "percent"],
    ["ten percent", 10, "percent"],
    ["four point nine percent", 4.9, "percent"],
    ["66 dollars 91", 66.91, "dollars"],
    ["66 dollars oh 5", 66.05, "dollars"],
    ["66 dollars 91, so", 66.91, "dollars"],
    ["63 dollars and 59 cents", 63.59, "dollars"],
    ["63 dollars 59 cents", 63.59, "dollars"],
    ["sixty six dollars ninety one", 66.91, "dollars"],
    ["sixty five fifty", 65.5, "dollars"],
    ["sixty five", 65, null],
    ["a hundred and five", 105, null],
    ["two hundred", 200, null],
    ["ninety seven thousand one hundred and twenty four", 97_124, null],
    ["seventy dollars", 70, "dollars"],
    ["half", undefined, undefined],
  ])("hears %j", (text, value, unit) => {
    expect(heard(text)).toEqual(value === undefined ? [] : [[value, unit]]);
  });

  it("finds each number in a sentence", () => {
    expect(heard("from 66 down to 60 dollars, so 9 percent")).toEqual([[66, null], [60, "dollars"], [9, "percent"]]);
  });

  it("doesn't glue separate numbers together", () => {
    expect(heard("65 5")).toEqual([[65, null], [5, null]]);
    expect(heard("at 66 dollars, 5 percent away")).toEqual([[66, "dollars"], [5, "percent"]]);
    expect(heard("500 dollars and 5 SOL")).toEqual([[500, "dollars"], [5, null]]);
  });

  it("ignores property names that look like words", () => {
    expect(heard("constructor toString valueOf")).toEqual([]);
  });
});
