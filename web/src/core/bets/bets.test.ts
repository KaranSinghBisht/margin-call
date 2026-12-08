import { describe, expect, it } from "vitest";
import { afterAction, openCall, takeTurn } from "../call";
import { classify, normalize } from "../hear/intent";
import { newPlayAccount } from "../play/account";
import { account, btcShort, solLong } from "../testFacts";
import type { AccountFacts, CallState, TurnInput } from "../types";
import { bestCover, type PriceMarket } from "./cover";
import type { OddsQuote } from "./odds";
import { betName, strikeOf } from "./names";
import { betNews } from "./news";
import { betsSummary } from "./speak";
import type { BetFacts, Cover } from "./types";
import { placeBet, playBetFacts, settleBets, type BetMarket } from "./wallet";

const NOW = 1_796_300_000_000;
const YEAR = "What price will Solana hit in 2026?";
const WEEK = "What price will Solana hit December 7-13?";

const strike = (event: string, title: string, buyYes: number, change: Partial<PriceMarket> = {}): PriceMarket => ({
  marketId: `${event}-${title}`, event, title, open: true, buyYes, buyNo: 1 - buyYes, sellYes: buyYes - 0.01, sellNo: 0.98 - buyYes, closesAt: NOW + 86_400_000, ...change,
});

describe("names", () => {
  it("says a price market the way a person would", () => {
    expect(strikeOf(YEAR, "↓ 50")).toEqual({ asset: "Solana", down: true, level: 50, period: "in 2026" });
    expect(strikeOf("What price will Bitcoin hit in December?", "↑ 52,500")?.level).toBe(52_500);
    expect(betName(WEEK, "↓ 60", true)).toBe("Solana dips to 60 dollars between December 7 and 13");
    expect(betName(YEAR, "↓ 50", false)).toBe("Solana stays above 50 dollars in 2026");
    expect(strikeOf("Lakers vs. Celtics", "↓ 50")).toBeNull();
  });

  it("names other markets by their pick", () => {
    expect(betName("Lakers vs. Celtics", "Lakers", true)).toBe("Lakers, in Lakers vs. Celtics");
    expect(betName("Lakers vs. Celtics", "Lakers", false)).toBe("against Lakers, in Lakers vs. Celtics");
    expect(betName("US national Bitcoin reserve before 2027?", "Yes", true)).toBe("yes on US national Bitcoin reserve before 2027");
    expect(betName("Bitcoin Up or Down - December 7, 4:30AM-4:45AM ET", "Down", true)).toBe("Down, in Bitcoin Up or Down");
  });
});

describe("choosing cover", () => {
  const markets = [strike(YEAR, "↓ 50", 0.41), strike(WEEK, "↓ 64", 0.3), strike(WEEK, "↓ 60", 0.12), strike(YEAR, "↑ 140", 0.02), strike(WEEK, "↓ 70", 0.95)];

  it("prefers a level the price reaches before liquidation, nearest to it", () => {
    // Liquidation is at 63.59: dipping to 64 comes first, so it pays before the position is lost.
    expect(bestCover(solLong, markets, NOW)).toMatchObject({ level: 64, beforeLiquidation: true, spoken: "Solana dips to 64 dollars between December 7 and 13" });
  });

  it("falls back to the nearest level past liquidation", () => {
    expect(bestCover(solLong, markets.filter(({ title }) => title !== "↓ 64"), NOW)).toMatchObject({ level: 60, beforeLiquidation: false });
  });

  it("covers a short with a market on the price rising, and skips closed or certain ones", () => {
    const btc = [strike("What price will Bitcoin hit in 2026?", "↑ 105,000", 0.2), strike("What price will Bitcoin hit in 2026?", "↑ 100,000", 0.5, { open: false })];
    expect(bestCover(btcShort, btc, NOW)).toMatchObject({ level: 105_000, beforeLiquidation: true });
    expect(bestCover(solLong, [strike(WEEK, "↓ 64", 0.3, { closesAt: NOW - 1 })], NOW)).toBeNull();
    // Over before the night is: a lottery ticket, not cover.
    expect(bestCover(solLong, [strike(WEEK, "↓ 64", 0.3, { closesAt: NOW + 6 * 3600_000 })], NOW)).toBeNull();
  });
});

describe("play bets", () => {
  const bet = { marketId: "m1", spoken: "Solana dips to 64 dollars", side: "yes" as const, usd: 10, price: 0.25, closesAt: null, by: "call" as const };
  const market = (change: Partial<BetMarket> = {}): Record<string, BetMarket> => ({ m1: { open: true, result: null, sell: { yes: 0.5, no: 0.48 }, live: false, closesAt: null, ...change } });

  it("pays from its own wallet, and is worth what it would sell for", () => {
    const placed = placeBet(newPlayAccount(), bet, NOW)!;
    expect(placed.betCashUsd).toBe(190);
    expect(placed.cashUsd).toBe(newPlayAccount().cashUsd);
    expect(playBetFacts(placed, market())[0]).toMatchObject({ contracts: 40, valueUsd: 20, pnlUsd: 10, payoutUsd: 40, status: "open" });
    expect(placeBet(newPlayAccount(), { ...bet, usd: 500 }, NOW)).toBeNull();
  });

  it("pays out a winner and keeps the result", () => {
    const placed = placeBet(newPlayAccount(), bet, NOW)!;
    const settled = settleBets(placed, market({ open: false, result: "yes" }), NOW);
    expect(settled.betCashUsd).toBe(230);
    expect(settled.bets).toEqual([]);
    expect(betsSummary({ bets: playBetFacts(settled, {}) })).toBe("You won $40 on Solana dips to 64 dollars.");
  });
});

describe("bets and cover on a call", () => {
  const cover: Cover = { symbol: "SOL", marketId: "m1", spoken: "Solana dips to 64 dollars this week", level: 64, price: 0.25, beforeLiquidation: true, closesAt: null };
  const play = (change: Partial<AccountFacts> = {}) => account([solLong], { source: "play", cover: [cover], ...change });
  const turn = (facts: AccountFacts, state: CallState, heard: string | null, digits: string | null = null): TurnInput => ({ facts, state, heard, digits, scope: "anytime" });

  it("hears bets and cover", () => {
    expect(classify(normalize("How are my bets doing?")).kind).toBe("bets");
    expect(classify(normalize("Can you hedge it?")).kind).toBe("cover");
    expect(classify(normalize("insure my SOL long")).kind).toBe("cover");
  });

  it("offers cover once a hold has gone through, and buys it on 1", () => {
    const ring = openCall(play(), "ring", "SOL", "anytime");
    const after = afterAction(play(), play(), { kind: "hold", minutes: 30 }, { ...ring.state, warning: "SOL" });
    expect(after.say).toMatch(/^I'll leave it alone for half an hour\..* pays \$40 if Solana dips to 64 dollars this week\. That's before your liquidation price\. Press 1 or say yes\.$/);
    const bought = takeTurn(turn(play(), after.state, null, "1"));
    expect(bought.action).toEqual({ kind: "cover", cover, usd: 10 });
    expect(afterAction(play(), play(), bought.action!, bought.state).say).toBe("Done. You're covered: $40 if Solana dips to 64 dollars this week. Anything else?");
  });

  it("tells a real account where to find cover, and never buys it", () => {
    const real = account([solLong], { cover: [cover] });
    const asked = takeTurn(turn(real, openCall(real, "ask").state, "insure it"));
    expect(asked.say).toContain("If you want cover, Jupiter has a bet that pays a dollar a contract if Solana dips to 64 dollars this week.");
    expect(asked.state.pending).toBeNull();
  });

  it("answers about bets in a few words", () => {
    const bets: BetFacts[] = [
      { id: "a", marketId: "a", spoken: "Lakers, in Lakers vs. Celtics", side: "yes", contracts: 50, avgPrice: 0.4, price: 0.6, costUsd: 20, valueUsd: 30, pnlUsd: 10, payoutUsd: 50, status: "open", live: true, closesAt: null },
    ];
    const asked = takeTurn(turn(play({ bets }), openCall(play({ bets }), "ask").state, "how are my bets doing"));
    expect(asked.say).toBe("Your bet on Lakers, in Lakers vs. Celtics is worth $30, up $10. Anything else?");
  });
});

describe("news about bets", () => {
  const open = (price: number): BetFacts => ({
    id: "a", marketId: "a", spoken: "Lakers, in Lakers vs. Celtics", side: "yes", contracts: 50, avgPrice: 0.4, price, costUsd: 20, valueUsd: 50 * price, pnlUsd: 50 * price - 20, payoutUsd: 50, status: "open", live: true, closesAt: null,
  });

  it("notes a new bet, then tells about a big swing once", () => {
    const first = betNews([open(0.4)], null, 0);
    expect(first.said).toBeNull();
    expect(betNews([open(0.5)], first.notes, 0).said).toBeNull();
    const swing = betNews([open(0.65)], first.notes, 0);
    expect(swing.said).toBe("Your bet on Lakers, in Lakers vs. Celtics has moved from 40 cents to 65 cents a contract. It's worth about $33 now, up about $13.");
    expect(betNews([open(0.7)], swing.notes, 0).said).toBeNull();
  });

  it("tells about a win once, before anything else", () => {
    const won: BetFacts = { ...open(0.9), id: "b", status: "won", price: null, valueUsd: null, pnlUsd: null };
    const told = betNews([open(0.9), won], { prices: { a: 0.4 }, told: [] }, 0);
    expect(told.said).toBe("You won $50 on Lakers, in Lakers vs. Celtics.");
    expect(betNews([won], told.notes, 0).said).toBeNull();
    // Wins from before the phone was connected aren't news, and neither are old ones that we only see now.
    expect(betNews([won], null, 0).said).toBeNull();
    const old: BetFacts = { ...won, id: "c", venue: "World", decidedAt: 0 };
    expect(betNews([old], told.notes, 60_000).said).toBe("You won $50 on World, with Lakers, in Lakers vs. Celtics.");
    expect(betNews([old], told.notes, 3 * 3600_000).said).toBeNull();
  });
});

describe("the odds of a price", () => {
  const quote = (spoken: string, down: boolean, level: number, buyYes: number): OddsQuote => ({ marketId: spoken, spoken, symbol: "SOL", down, level, buyYes, buyNo: 1 - buyYes, closesAt: null });
  const odds = [quote("Solana reaches 80 dollars in December", false, 80, 0.27), quote("Solana dips to 50 dollars in 2026", true, 50, 0.41), quote("Solana dips to 40 dollars in 2026", true, 40, 0.18)];
  const facts = account([solLong], { odds });
  const ask = (heard: string) => takeTurn({ facts, state: openCall(facts, "ask").state, heard, digits: null, scope: "anytime" }).say;

  it("quotes the market at the level asked about", () => {
    expect(classify(normalize("What are the odds Solana hits 80?")).kind).toBe("odds");
    expect(ask("What are the odds Solana hits 80?")).toBe("Solana reaches 80 dollars in December. Jupiter's market is at 27 cents a contract, so traders give it about 27 percent. Anything else?");
    expect(ask("what's the chance sol drops to 40")).toMatch(/^Solana dips to 40 dollars in 2026\. .* about 18 percent\./);
  });

  it("says when it only has a nearby level, and gives both sides when no level is named", () => {
    expect(ask("what are the odds solana falls to 45")).toMatch(/^I don't have a market at that level\. The nearest: Solana dips to (50|40) dollars/);
    expect(ask("what are the odds for solana")).toBe("On Jupiter: Solana reaches 80 dollars in December, 27 percent. Solana dips to 50 dollars in 2026, 41 percent. Anything else?");
    expect(takeTurn({ facts: account([solLong]), state: openCall(account([solLong]), "ask").state, heard: "what are the odds", digits: null, scope: "anytime" }).say).toBe("I don't have prediction market prices for that right now. Anything else?");
  });
});

describe("what goes to a model", () => {
  const asks = (heard: string, state = openCall(account([solLong]), "ask").state) => takeTurn({ facts: account([solLong]), state, heard, digits: null, scope: "anytime" });

  it.each(["why am I so close to getting liquidated", "what is funding", "what even is leverage, explain it simply", "why is my bet down", "how do prediction markets work", "what's the difference between my bet and my position"])("explains: %s", (heard) => expect(asks(heard).needsModel).toBe(true));
  it.each(["what's the funding", "what's my leverage", "how far am I from liquidation", "how are my bets doing", "I mean close it", "explain nothing, just cut it in half"])("has a plain answer for: %s", (heard) => expect(asks(heard).needsModel).toBe(false));

  it.each(["are you a real person", "Is this a robot?", "am I talking to an AI", "are you human"])("says itself that it's a computer: %s", (heard) =>
    expect(asks(heard)).toMatchObject({ needsModel: false, say: expect.stringMatching(/^I'm a computer, not a person\./) }));

  it("never lets a model talk over a trade that wasn't confirmed", () => {
    const asked = asks("cut it in half");
    expect(asked.state.pending).not.toBeNull();
    expect(asks("why is it so close to liquidation", asked.state)).toMatchObject({ needsModel: false, say: expect.stringMatching(/^Nothing was changed\./) });
  });

  it("knows cover they have from cover they want", () => {
    const kind = (heard: string) => classify(normalize(heard)).kind;
    expect(["is my insurance worth anything", "am I covered?"].map(kind)).toEqual(["bets", "bets"]);
    expect(["how are my predictions doing", "what's your prediction", "can you predict the price"].map(kind)).toEqual(["bets", "advice", "advice"]);
    expect(["insure my SOL long", "get me some insurance", "I want to add to my cover"].map(kind)).toEqual(["cover", "cover", "cover"]);
  });
});
