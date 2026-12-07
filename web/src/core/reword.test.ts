import { describe, expect, it } from "vitest";
import { openCall, takeReworded } from "./index";
import { account, solLong } from "./testFacts";
import type { CallState, Quote, TurnInput } from "./types";

const SOL: Quote = { symbol: "SOL", spoken: "SOL", assetId: 0, price: 60, maxLeverage: 25, maintenance: 0.02, fee: 0.00035, decimals: 2 };
const facts = account([solLong], { source: "play", collateralUsd: 5_000, equityUsd: 5_000, markets: [SOL] });

const said = (heard: string, state: Partial<CallState> = {}, previous?: string): TurnInput => ({
  facts, heard, digits: null, scope: "anytime", previous, state: { ...openCall(facts, "ask").state, ...state },
});

describe("plainer words from a model", () => {
  it("are read back like the caller's own", () => {
    const turn = takeReworded(said("throw another 2 on top of that bad boy"), "buy 2 more SOL");
    expect(turn?.action).toBeNull();
    expect(turn?.state.pending).toMatchObject({ kind: "add", symbol: "SOL", size: 2 });
    expect(turn?.say).toContain("That buys 2 SOL");
  });

  it("can't bring in a number that nobody said", () => expect(takeReworded(said("throw some more on top"), "buy 50 more SOL")).toBeNull());
  it("can't repeat one when it isn't known what we said", () => expect(takeReworded(said("same thing again"), "buy 2 more SOL")).toBeNull());
  it("can repeat it when it's known what we said", () =>
    expect(takeReworded(said("same thing again", {}, "Done. Bought 2 SOL."), "buy 2 more SOL")?.state.pending).toMatchObject({ size: 2 }));

  it.each(["yes", "confirm", "go ahead", "1", "goodbye", "thanks", "blah blah"])("can't be '%s'", (plain) => expect(takeReworded(said("mhm whatever"), plain)).toBeNull());

  it("can't touch a trade that is waiting for a yes", () => {
    const pending = { kind: "cut", symbol: "SOL", bps: 10_000 } as const;
    expect(takeReworded(said("sounds about right to me", { pending }), "close my SOL long")).toBeNull();
  });

  it("can't press a key in a warning", () => expect(takeReworded(said("the first one I guess", { mode: "ring", focus: "SOL" }), "one")).toBeNull());

  it("can set an alert, which costs nothing", () =>
    expect(takeReworded(said("give me a shout once sol is at 70"), "call me when SOL hits 70")?.action).toMatchObject({ kind: "alert" }));
});
