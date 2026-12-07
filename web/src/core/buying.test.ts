import { describe, expect, it } from "vitest";
import { afterAction, openCall, takeTurn } from "./call";
import { openAlert } from "./buying";
import { alertDue } from "./orders";
import { buy, newPlayAccount, playFacts, type PlayAccount } from "./play/account";
import { oneLong } from "./testFacts";
import type { AccountFacts, Action, AlertRule, CallState, Quote, TurnOutput } from "./types";

const NOW = 1_796_623_000_000;
const quotes: Quote[] = [
  { symbol: "SOL", spoken: "SOL", assetId: 0, price: 60, maxLeverage: 25, maintenance: 0.02, fee: 0.00035, decimals: 2 },
  { symbol: "BTC", spoken: "bitcoin", assetId: 1, price: 90_000, maxLeverage: 40, maintenance: 0.0125, fee: 0.00035, decimals: 4 },
];
const factsOf = (account: PlayAccount, markets = quotes) => playFacts(account, markets, "me", NOW);
const empty = factsOf(newPlayAccount());
const held = factsOf(buy(newPlayAccount(), quotes, { symbol: "SOL", side: "long", size: 50, by: "site" }, NOW)!);

const says = (heard: string, facts: AccountFacts = held, state: CallState = openCall(facts, "ask").state): TurnOutput =>
  takeTurn({ facts, state, heard, digits: null, scope: "anytime" });
const pending = (heard: string, facts = held) => {
  const order = says(heard, facts).state.pending;
  return order?.kind === "add" ? [order.symbol, order.side, order.size] : (order?.kind ?? null);
};

describe("buying by voice", () => {
  it("reads the order back, and only a yes places it", () => {
    const asked = says("okay do one thing, buy 10 more of this position");
    expect(asked.action).toBeNull();
    expect(asked.say).toBe("That buys 10 SOL at about 60 dollars, worth $600. You'd be long 60 SOL, 26 percent from liquidation. Press 1 or say yes to confirm.");
    expect(says("confirm", held, asked.state)).toMatchObject({ say: "Okay. Buying 10 SOL now.", action: { kind: "add", symbol: "SOL", side: "long", size: 10, price: 60 } });
    for (const unsure of ["um", "no", "maybe", "wait", "what's the price", "yes buy 20", "sure, why not"]) expect([unsure, says(unsure, held, asked.state).action]).toEqual([unsure, null]);
    for (const sure of ["yes", "yes buy it", "yes, buy 10 more", "go ahead"]) expect([sure, says(sure, held, asked.state).action?.kind]).toEqual([sure, "add"]);
  });

  it.each([
    ["buy 10 more", ["SOL", "long", 10]],
    ["Can you add 5 SOL", ["SOL", "long", 5]],
    ["double it", ["SOL", "long", 50]],
    ["double down", ["SOL", "long", 50]],
    ["add 20 percent", ["SOL", "long", 10]],
    ["buy 300 dollars more", ["SOL", "long", 5]],
    ["buy $900 of bitcoin", ["BTC", "long", 0.01]],
    ["go long bitcoin with 90 dollars at 5x", ["BTC", "long", 0.005]],
    ["open a 10x short on bitcoin with 90 dollars", ["BTC", "short", 0.01]],
    ["put 90 dollars on bitcoin", ["BTC", "long", 0.005]],
    ["bet 90 dollars that bitcoin goes down", ["BTC", "short", 0.005]],
    ["short 0.01 bitcoin", ["BTC", "short", 0.01]],
    ["I want to buy half again as much, 25 more", ["SOL", "long", 25]],
  ])("understands %j", (heard, order) => expect(pending(heard)).toEqual(order));

  it.each([
    "how is my long doing", "how long have I had this", "when did I buy", "where did I get in", "should I buy more", "is it time to buy", "don't buy anything", "what did I put in",
    "add more collateral", "deposit 100 dollars", "set a stop loss at 50", "will it go up", "my short is doing well", "how much did I buy", "get me a summary", "take your time", "make it quick",
  ])("never takes %j for an order", (heard) => expect(pending(heard)).toBeNull());

  it("still closes and cuts", () => {
    for (const heard of ["close it", "sell half", "sell 10 SOL", "get me out", "take it off"]) expect([heard, pending(heard)]).toEqual([heard, "cut"]);
  });

  it("asks how much, and understands the answer", () => {
    const asked = says("buy more");
    expect(asked).toMatchObject({ say: "How much SOL do you want to buy? Say a number, or an amount in dollars.", action: null });
    expect(says("ten", held, asked.state).state.pending).toMatchObject({ kind: "add", size: 10 });
    expect(says("600 dollars", held, asked.state).state.pending).toMatchObject({ size: 10 });
    expect(says("never mind", held, asked.state).state).toMatchObject({ pending: null, wants: undefined });
    expect(says("10", held, says("how am I doing", held, asked.state).state).state.pending).toBeNull();
  });

  it("opens a first position, and quotes any market", () => {
    const opening = openCall(empty, "ask");
    expect(opening).toMatchObject({ end: false, say: "It's Margin Call. You have no open positions. Your account is worth $1,000. Say something like, buy 2 SOL, or ask me a price." });
    expect(says("what's bitcoin at", empty).say).toBe("Bitcoin is at $90,000. Anything else?");
    expect(says("put 100 dollars on solana", empty).say).toBe(
      "That buys 8.33 SOL at about 60 dollars, worth $500. It puts $100 of your balance behind it, at 5 times. You'd be long, nowhere near liquidation. Press 1 or say yes to confirm.",
    );
    expect(says("buy more", empty).say).toContain("Which market?");
  });

  it("says why it can't", () => {
    expect(says("buy 5000 SOL").say).toMatch(/^That's more than your account can carry\. The most I can add is [\d.]+ SOL\./);
    expect(says("short 5 SOL").say).toContain("You have a SOL long. Close that first");
    expect(says("long bitcoin with 10 dollars at 100x").say).toContain("The most leverage Phoenix allows on bitcoin is 40 times.");
    expect(says("buy 10 dogecoin").say).toContain("I can't trade DOGE on this account.");
  });

  it("only previews a what-if", () => {
    const asked = says("what if I bought 10 more");
    expect(asked).toMatchObject({ action: null, state: { pending: null } });
    expect(asked.say).toMatch(/^That would buy 10 SOL at about 60 dollars/);
  });

  it("asks again when the price has run away", () => {
    const { state } = says("buy 10 more");
    const moved = factsOf(buy(newPlayAccount(), quotes, { symbol: "SOL", side: "long", size: 50, by: "site" }, NOW)!, [{ ...quotes[0], price: 62 }, quotes[1]]);
    const again = says("yes", moved, state);
    expect(again).toMatchObject({ action: null, state: { pending: { price: 62, size: 10 } } });
    expect(again.say).toMatch(/^The price has moved since I asked\. That buys 10 SOL at about 62 dollars/);
    expect(says("yes", moved, again.state).action).toMatchObject({ price: 62 });
  });

  it("can't buy on a real account, which only ever gets smaller", () => {
    for (const heard of ["buy 10 more", "double it", "open a long on bitcoin"]) {
      expect(says(heard, oneLong)).toMatchObject({ action: null, say: expect.stringContaining("I can only make a position smaller."), state: { pending: null } });
    }
  });

  it("reports what happened", () => {
    const action: Action = { kind: "add", symbol: "SOL", side: "long", size: 50, price: 60 };
    expect(afterAction(empty, held, action, openCall(empty, "ask").state).say).toBe("Done. You're long 50 SOL from 60 dollars. Liquidation is at 40 dollars 84, 32 percent away. Anything else?");
    expect(afterAction(held, held, action, openCall(held, "ask").state, "failed").say).toContain("Nothing was changed.");
  });
});

describe("alerts by voice", () => {
  const rule = (heard: string, facts = held) => {
    const { action } = says(heard, facts);
    return action?.kind === "alert" ? action.rule : null;
  };

  it.each([
    ["call me when SOL hits 70", { kind: "price", symbol: "SOL", above: true, at: 70 }],
    ["wake me up if it drops to 50 dollars", { kind: "price", symbol: "SOL", above: false, at: 50 }],
    ["let me know when bitcoin reaches 100000", { kind: "price", symbol: "BTC", above: true, at: 100_000 }],
    ["tell me if it falls 10 percent", { kind: "price", symbol: "SOL", above: false, at: 54 }],
    ["let me know if my position reaches 2x my capital", { kind: "equity", above: true, said: "Your account has doubled." }],
    ["call me when my account doubles", { kind: "equity", above: true, said: "Your account has doubled." }],
    ["ring me when I'm up 200 dollars", { kind: "equity", above: true, said: "You're up $200." }],
    ["call me if I'm down 100 dollars", { kind: "equity", above: false, said: "You're down $100." }],
    ["call me when my balance hits 1500 dollars", { kind: "equity", above: true, at: 1500 }],
  ])("understands %j", (heard, expected) => expect(rule(heard)).toMatchObject(expected));

  it("confirms in words, and says so if it's true already", () => {
    const set = says("call me when SOL hits 70");
    expect(afterAction(held, held, set.action!, set.state).say).toBe("Okay. I'll call you when SOL gets up to 70 dollars. Anything else?");
    expect(says("call me when SOL hits 60").say).toContain("It's there already.");
    expect(says("call me when the moon is full")).toMatchObject({ action: null, say: expect.stringContaining("Nothing was changed.") });
  });

  it("rings once it's true", () => {
    const doubled: AlertRule = { kind: "equity", above: true, at: 1_500, said: "Your account has doubled." };
    expect([alertDue(doubled, held), alertDue(doubled, { ...held, equityUsd: 1_500 })]).toEqual([false, true]);
    const low: AlertRule = { kind: "price", symbol: "SOL", spoken: "SOL", above: false, at: 60 };
    expect([alertDue(low, held), alertDue({ ...low, at: 59 }, held), alertDue({ ...low, symbol: "XRP" }, held)]).toEqual([true, false, false]);
    const call = openAlert(held, doubled, true);
    expect(call.say).toBe("It's Margin Call. Your account has doubled. You asked me to call when that happened. Your SOL long is about even. Do you want to close it, cut it in half, or keep it?");
    expect(says("close it", held, call.state).state.pending).toMatchObject({ kind: "cut", symbol: "SOL", bps: 10_000 });
    expect(says("keep it", held, call.state).action).toBeNull();
  });
});
