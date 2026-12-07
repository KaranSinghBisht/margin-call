import { describe, expect, it } from "vitest";
import { answerQuestion } from "../answers";
import { oneLong, solLong, twoPositions } from "../testFacts";
import { checkNumbers } from "./numberCheck";

describe("checkNumbers", () => {
  it.each([
    "Your SOL long is down $243.",
    "You got in at 71 dollars 25 and SOL is at $66.91 now.",
    "It's about 5 percent from liquidation, at 63.59.",
    "You're long 56 SOL, worth about $3,700.",
    "You've paid $1.20 in funding.",
    "One of your positions is close to liquidation.",
    "Funding is a fee that longs and shorts pay each other.",
  ])("accepts %j", (answer) => expect(checkNumbers(answer, oneLong)).toEqual({ ok: true, unknown: [] }));

  it.each([
    ["SOL will probably reach $80 tomorrow.", ["$80"]],
    ["You could lose 900 dollars.", ["900 dollars"]],
    ["You could lose nine hundred dollars.", ["nine hundred dollars"]],
    ["There's a 70 percent chance it recovers.", ["70 percent"]],
    ["You should cut half of it.", ["half"]],
    ["You've lost thousands.", ["thousands"]],
    ["Your entry was 71.52.", ["71.52"]],
    ["That's ½ of your account.", ["½"]],
    ["You're down ٢٤٣ dollars.", ["٢"]],
  ])("rejects the invented number in %j", (answer, unknown) => expect(checkNumbers(answer, oneLong)).toEqual({ ok: false, unknown }));

  it("doesn't let the question supply the number", () => {
    expect(checkNumbers("Yes, at 42 dollars you'd be fine.", oneLong).ok).toBe(false);
  });

  it("accepts the voice's own answers", () => {
    for (const kind of ["summary", "pnl", "price", "distance", "entry", "size", "funding", "balance"] as const) {
      const say = answerQuestion({ kind }, { facts: twoPositions, scope: "danger", position: solLong, named: true });
      expect([say, checkNumbers(say ?? "", twoPositions).unknown]).toEqual([say, []]);
    }
  });
});
