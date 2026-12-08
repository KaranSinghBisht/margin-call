import { describe, expect, it } from "vitest";
import { afterAction, openCall, quickAnswer, takeTurn } from "./call";
import { account as realAccount, btcShort, solLong } from "./testFacts";
import type { AccountFacts, CallState, PositionScope, Scope, TurnOutput } from "./types";

// Play money, where a spoken yes is enough. Real money has its own tests at the end.
const account: typeof realAccount = (positions, change) => realAccount(positions, { source: "play", ...change });
const oneLong = account([solLong]);
const twoPositions = account([solLong, btcShort]);
const empty = account([], { equityUsd: 500 });

const ring = (facts: AccountFacts = oneLong) => openCall(facts, "ring", "SOL").state;
const ask = (facts: AccountFacts = oneLong) => openCall(facts, "ask").state;

interface Said { heard?: string; key?: string; facts?: AccountFacts; scope?: Scope }
const turn = (state: CallState, { heard, key, facts = oneLong, scope = "danger" }: Said): TurnOutput =>
  takeTurn({ facts, state, heard: heard ?? null, digits: key ?? null, scope });

describe("opening", () => {
  it("says what's wrong first, then the keys", () => {
    expect(openCall(oneLong, "ring", "SOL").say).toBe(
      "It's Margin Call. Your SOL long is 5 percent from liquidation. Press 1 to cut it in half, 2 to close it, or 3 to hold.",
    );
  });

  it("doesn't offer keys it can't honour", () => {
    const { say, state } = openCall(oneLong, "ring", "SOL", "none");
    expect(say).toBe("It's Margin Call. Your SOL long is 5 percent from liquidation. I can't trade for you yet, so you'd need to act in Phoenix. Ask me anything.");
    expect(turn(state, { key: "1", scope: "none" }).action).toBeNull();
  });

  it("opens a call you made with how you're doing", () => {
    expect(openCall(account([btcShort]), "ask").say).toBe("It's Margin Call. Your bitcoin short is up $438. What would you like to know?");
    expect(openCall(twoPositions, "ask").say).toBe(
      "It's Margin Call. You have 2 positions, and you're up $195 overall. Your SOL long is 5 percent from liquidation. What would you like to know?",
    );
  });

  it("says when the phone rang before the guard may act", () => {
    const { say, state } = openCall(account([{ ...solLong, distancePct: 9 }]), "ring", "SOL", "danger", 5);
    expect(say).toBe("It's Margin Call. Your SOL long is 9 percent from liquidation. I can cut it once it's within 5 percent. Ask me anything.");
    expect(state.mode).toBe("ask");
    expect(openCall(oneLong, "ring", "SOL", "danger", 5).state.mode).toBe("ring");
  });

  it("ends politely when there's nothing to talk about", () => {
    expect(openCall(empty, "ask")).toMatchObject({ say: "It's Margin Call. You have no open positions. Your account is worth $500.", end: true });
    expect(openCall(empty, "ring", "SOL")).toMatchObject({ end: true, action: null });
    expect(openCall(account([btcShort]), "ring", "SOL")).toMatchObject({ end: false, state: { mode: "ask", focus: "BTC" } });
  });
});

describe("ring keys", () => {
  it.each([
    ["1", { kind: "cut", symbol: "SOL", bps: 5000 }, "Okay. Cutting your SOL long in half now."],
    ["2", { kind: "cut", symbol: "SOL", bps: 10_000 }, "Okay. Closing your SOL long now."],
    ["3", { kind: "hold", minutes: 30 }, "Okay."],
  ])("key %s acts at once", (key, action, say) => {
    expect(turn(ring(), { key })).toMatchObject({ action, say, end: false });
  });

  it.each(["0", "4", "9", "*", "#"])("key %s does nothing", (key) => expect(turn(ring(), { key }).action).toBeNull());

  it("stay on the position the phone rang for, whatever was asked in between", () => {
    const asked = turn(ring(twoPositions), { heard: "what's bitcoin at", facts: twoPositions });
    expect(asked.say).toBe("Bitcoin is at $97,124. Press 1 to cut your SOL long in half, 2 to close it, or 3 to hold.");
    expect(turn(asked.state, { key: "1", facts: twoPositions }).action).toEqual({ kind: "cut", symbol: "SOL", bps: 5000, agreed: 56 });
  });

  it("never move to another position when the first one is gone", () => {
    const result = turn(ring(twoPositions), { key: "1", facts: account([btcShort]) });
    expect(result).toMatchObject({ action: null, say: "That position is already closed. Anything else?" });
  });

  it("stop meaning anything after one was used", () => {
    const cut = turn(ring(), { key: "1" });
    const after = afterAction(oneLong, account([{ ...solLong, size: 28 }]), cut.action!, cut.state);
    expect(after.state.mode).toBe("ask");
    expect(turn(after.state, { key: "1" }).action).toBeNull();
    expect(turn(after.state, { key: "2" }).action).toBeNull();
  });

  it("refuse outside the call line, without changing anything", () => {
    const facts = account([{ ...solLong, distancePct: 7.4 }]);
    const result = turn(ring(), { key: "1", facts });
    expect(result.action).toBeNull();
    expect(result.say).toBe("I can only cut it within 5 percent of liquidation. It's 7.4 percent away now, so nothing was changed. Anything else?");
    expect(turn(ring(), { key: "1", facts, scope: "anytime" }).action).not.toBeNull();
  });
});

describe("spoken trades", () => {
  const proposed = (heard = "cut it in half", state = ring()) => turn(state, { heard });

  it("are read back before anything happens", () => {
    expect(proposed()).toMatchObject({
      action: null,
      say: "That sells 28 SOL at about 66 dollars 91. Press 1 or say yes to confirm.",
      state: { pending: { kind: "cut", symbol: "SOL", bps: 5000 } },
    });
    expect(proposed("close it").say).toBe("That closes your SOL long. It sells 56 SOL at about 66 dollars 91. Press 1 or say yes to confirm.");
    expect(proposed("one").action).toBeNull();
    expect(proposed("sell twenty SOL").say).toContain("That sells 20 SOL");
  });

  it("buy back a short", () => {
    const facts = account([{ ...btcShort, distancePct: 3 }]);
    expect(turn(ask(facts), { heard: "close half", facts }).say).toBe("That buys back 0.25 bitcoin at about $97,124. Press 1 or say yes to confirm.");
  });

  it.each(["yes", "Yes.", "yeah", "yep", "yes please", "do it", "go ahead", "confirm", "Yeah, do it now", "one", "okay yes", "yes, cut it in half"])("%j confirms", (heard) => {
    expect(turn(proposed().state, { heard }).action).toEqual({ kind: "cut", symbol: "SOL", bps: 5000, agreed: 56 });
  });

  it("key 1 confirms, and every other key cancels", () => {
    expect(turn(proposed("close it").state, { key: "1" }).action).toEqual({ kind: "cut", symbol: "SOL", bps: 10_000, agreed: 56 });
    for (const key of ["2", "3", "0", "9"]) {
      expect(turn(proposed().state, { key })).toMatchObject({ action: null, state: { pending: null }, say: expect.stringContaining("Nothing was changed.") });
    }
  });

  it.each([
    "maybe", "okay", "sure", "um", "I guess so", "no", "nope", "wait", "hello", "what's the price", "yes but not now", "yeah no", "yes wait", "kssshh",
    "not yes", "I don't know", "say yes", "yesterday", "if yes then what", "two", "bye", "thanks", "yes close it", "yes close my bitcoin",
  ])("%j doesn't", (heard) => {
    const result = turn(proposed().state, { heard });
    expect(result.action).toBeNull();
    if (!/close/.test(heard)) {
      expect(result.state.pending).toBeNull();
      expect(result.say.toLowerCase()).toContain("nothing was changed");
    }
  });

  it("silence cancels and says so", () => {
    const result = turn(proposed().state, {});
    expect(result).toMatchObject({ action: null, state: { pending: null } });
    expect(result.say).toMatch(/^Nothing was changed\./);
    expect(turn(result.state, { heard: "yes" }).action).toBeNull();
  });

  it("a different trade replaces the first and is read back too", () => {
    const changed = turn(proposed().state, { heard: "no, close it" });
    expect(changed).toMatchObject({ action: null, state: { pending: { bps: 10_000 } } });
  });

  it("can be heard again", () => {
    const again = turn(proposed().state, { heard: "sorry?" });
    expect(again).toMatchObject({ action: null, say: proposed().say, state: { pending: { bps: 5000 } } });
  });

  it("aren't possible without a guard", () => {
    const result = turn(ask(), { heard: "close it", scope: "none" });
    expect(result).toMatchObject({ action: null, state: { pending: null } });
    expect(result.say).toBe("I can't trade for you yet. Switch on the guard on the Margin Call site, and I can do it from here. Anything else?");
  });

  it("check the rules again at the moment of the yes", () => {
    const safe = account([{ ...solLong, distancePct: 9 }]);
    expect(turn(proposed().state, { heard: "yes", facts: safe }).action).toBeNull();
    expect(turn(proposed().state, { heard: "yes", scope: "none" }).action).toBeNull();
    expect(turn(proposed().state, { heard: "yes", facts: empty }).action).toBeNull();
  });

  it("follow the guard of the position they're about", () => {
    const facts = account([solLong, { ...btcShort, distancePct: 7 }]);
    const say = (heard: string, scopes: Record<string, PositionScope>) => takeTurn({ facts, state: ask(facts), heard, digits: null, scope: "danger", scopes });
    expect(say("close my bitcoin", { BTC: { scope: "none" } }).say).toContain("I can't trade for you yet");
    expect(say("close my bitcoin", { BTC: { scope: "danger", callLinePct: 5 } }).say).toContain("within 5 percent of liquidation");
    expect(say("close my bitcoin", { BTC: { scope: "danger", callLinePct: 8 } }).state.pending).toMatchObject({ symbol: "BTC" });
    expect(say("close my SOL", { BTC: { scope: "none" } }).state.pending).toMatchObject({ symbol: "SOL" });
  });

  it("only handles one position at a time", () => {
    const result = turn(ask(twoPositions), { heard: "close everything", facts: twoPositions });
    expect(result.say).toMatch(/^I can only do one at a time\. That closes your SOL long\./);
  });

  it("only shrinks, and only now", () => {
    expect(turn(ask(), { heard: "buy more" }).say).toBe("I can only make a position smaller. I can't open one, add to it, or move money. Anything else?");
    expect(turn(ask(), { heard: "close it when it hits 80" })).toMatchObject({ action: null, state: { pending: null } });
    expect(turn(ask(), { heard: "close my ether" }).say).toBe("You have no ETH position. You're long SOL. Anything else?");
  });
});

describe("questions", () => {
  const answer = (heard: string, facts = oneLong) => turn(ask(facts), { heard, facts }).say;

  it.each([
    ["how am I doing", "Your SOL long is down $243, and it's 5 percent from liquidation. Anything else?"],
    ["what's my profit", "Your SOL long is down $243. SOL has moved 6.1 percent against you since you got in at 71 dollars 25. Anything else?"],
    ["what's the price", "SOL is at 66 dollars 91. Anything else?"],
    ["where do I get liquidated", "Your SOL long gets liquidated at 63 dollars 59. That's 5 percent below the price now. Anything else?"],
    ["what's my entry", "You got into your SOL long at 71 dollars 25. Anything else?"],
    ["how big is it", "You're long 56 SOL, worth about $3,700. Anything else?"],
    ["what's the funding", "You've paid $1.20 in funding on your SOL long so far. Anything else?"],
    ["what if it goes to 75", "At 75 dollars, your SOL long would be up $210. That's $453 better than now. Anything else?"],
    ["what if it goes to 60", "Your SOL long would be liquidated before that, at 63 dollars 59. Anything else?"],
    ["do I have a stop loss", "No, your SOL long has no stop loss. Anything else?"],
    ["what's my leverage", "Your positions are worth 14.6 times your account. Anything else?"],
    ["should I close it", "I can't tell you what to do, or where the price is going. Your SOL long is 5 percent from liquidation. Anything else?"],
    ["what if I cut it in half", "That would sell 28 SOL at about 66 dollars 91, and leave you with 28 SOL. Anything else?"],
  ])("%s", (heard, say) => expect(answer(heard)).toBe(say));

  it("answers about the whole account, or the market you name", () => {
    expect(answer("how am I doing", twoPositions)).toBe("You're up $195 across 2 positions. The closest to liquidation is your SOL long, 5 percent away. Anything else?");
    expect(answer("how's bitcoin doing", twoPositions)).toBe("Bitcoin is at $97,124. Your bitcoin short is up $438, and it's 13 percent from liquidation. Anything else?");
    expect(answer("what am I holding", twoPositions)).toBe("You're long SOL, and short bitcoin. Anything else?");
    expect(answer("what if bitcoin hits 110k", twoPositions)).toBe("Your bitcoin short would be liquidated before that, at $110,000. Anything else?");
  });

  it("repeats the keys after every answer in a ring", () => {
    expect(turn(ring(), { heard: "how am I doing" }).say).toMatch(/Press 1 to cut it in half, 2 to close it, or 3 to hold\.$/);
  });

  it("asks for a model only when it has no answer, with a fallback ready", () => {
    expect(turn(ask(), { heard: "explain perps to me" })).toMatchObject({ needsModel: true, action: null, say: expect.stringContaining("I don't have an answer") });
    expect(turn(ask(), { heard: "how am I doing" }).needsModel).toBe(false);
  });

  it("works with no positions", () => {
    for (const heard of ["how am I doing", "what's my profit", "close it", "what if it goes to 60", "hello", "what's my leverage"]) {
      expect(turn(ask(empty), { heard, facts: empty })).toMatchObject({ action: null, say: expect.stringContaining("no open positions") });
    }
  });
});

describe("holding", () => {
  it("is read back like a trade, and capped at half an hour", () => {
    const asked = turn(ring(), { heard: "hold it for 20 minutes" });
    expect(asked).toMatchObject({ action: null, say: "That leaves it alone for 20 minutes. Press 1 or say yes to confirm." });
    for (const answer of [{ heard: "yes" }, { heard: "yes, hold it" }, { heard: "yes, hold it for 20 minutes" }, { key: "1" }]) {
      expect(turn(asked.state, answer).action).toEqual({ kind: "hold", minutes: 20 });
    }
    expect(turn(asked.state, { heard: "yes, hold it for 25 minutes" })).toMatchObject({ action: null, state: { pending: { minutes: 25 } } });
    expect(turn(ring(), { heard: "hold for three hours" })).toMatchObject({
      state: { pending: { minutes: 30 } }, say: "Half an hour is the longest I can hold. That leaves it alone for half an hour. Press 1 or say yes to confirm.",
    });
    expect(turn(ring(), { heard: "hold on" }).state.pending).toBeNull();
  });

  it("never starts because a switchboard says hold", () => {
    let state = ring();
    for (const heard of ["Please hold while I try to connect you", "Please hold", "Thank you for holding", "Please hold", "Please stay on the line"]) {
      const heardIt = turn(state, { heard });
      expect([heard, heardIt.action]).toEqual([heard, null]);
      state = heardIt.state;
    }
  });
});

describe("a position that changes before the answer", () => {
  const grown = account([{ ...solLong, size: 112 }]);
  const flipped = account([{ ...solLong, side: "short" }]);
  const smaller = account([{ ...solLong, size: 40 }]);
  const asked = () => turn(ring(), { heard: "close it" }).state;

  it.each([
    ["a key", ring, { key: "2" }],
    ["a spoken yes", asked, { heard: "yes" }],
    ["key 1 after a read-back", asked, { key: "1" }],
  ])("is read back again instead of cut: %s", (_, state, answer) => {
    const again = turn(state(), { ...answer, facts: grown });
    expect(again).toMatchObject({ action: null, state: { pending: { agreed: 112 } } });
    expect(again.say).toBe("Your position has changed since I asked. That closes your SOL long. It sells 112 SOL at about 66 dollars 91. Press 1 or say yes to confirm.");
    expect(turn(again.state, { heard: "yes", facts: grown }).action).toMatchObject({ bps: 10_000, agreed: 112 });
    const other = turn(state(), { ...answer, facts: flipped });
    expect(other).toMatchObject({ action: null, state: { pending: { agreed: -56 } }, say: expect.stringContaining("It buys back 56 SOL") });
  });

  it("isn't accepted just because something else was said in between", () => {
    const later = turn(ring(), { heard: "what's the price", facts: grown }).state;
    expect(turn(later, { key: "1", facts: grown })).toMatchObject({ action: null, say: expect.stringContaining("That sells 56 SOL") });
  });

  it("may shrink, because that only makes the trade smaller", () => {
    expect(turn(asked(), { heard: "yes", facts: smaller }).action).toEqual({ kind: "cut", symbol: "SOL", bps: 10_000, agreed: 56 });
  });

  it("is explained when only the guard noticed", () => {
    const refused = afterAction(oneLong, grown, { kind: "cut", symbol: "SOL", bps: 5000 }, ring(), "changed");
    expect(refused.say).toContain("Nothing was changed.");
    expect(refused).toMatchObject({ end: false, state: { mode: "ask", pending: null } });
  });
});

describe("afterAction", () => {
  const cut = { kind: "cut", symbol: "SOL", bps: 5000 } as const;
  const half = account([{ ...solLong, size: 28, liquidationPrice: 58.12, distancePct: 13.14 }]);

  it("says what's left after a cut", () => {
    expect(afterAction(oneLong, half, cut, ring()).say).toBe("Done. You have 28 SOL left. Liquidation is now at 58 dollars 12, 13 percent away. Anything else?");
    expect(afterAction(oneLong, account([{ ...half.positions[0], size: 45 }]), cut, ring()).say).toMatch(/^Only part of it filled\. You have 45 SOL left\./);
    expect(afterAction(oneLong, account([], { equityUsd: 255 }), { ...cut, bps: 10_000 }, ring()).say).toBe("Done. Your SOL long is closed. Your account is worth $255. Anything else?");
  });

  it("only says nothing changed when that's certain", () => {
    expect(afterAction(oneLong, null, cut, ring(), "failed").say).toContain("Nothing was changed.");
    expect(afterAction(oneLong, null, cut, ring(), "moved").say).toContain("Nothing was changed.");
    for (const output of [afterAction(oneLong, null, cut, ring()), afterAction(oneLong, oneLong, cut, ring()), afterAction(oneLong, null, cut, ring(), "lagging")]) {
      expect(output.say).not.toMatch(/nothing was changed|didn't go through/i);
    }
    expect(afterAction(oneLong, null, cut, ring()).end).toBe(true);
    expect(afterAction(oneLong, half, cut, ring(), "stale").say).toMatch(/^The guard already acted while we were talking, so I didn't cut again\. You have 28 SOL left\./);
  });

  it("explains a hold, and says when the guard couldn't be paused", () => {
    const hold = { kind: "hold", minutes: 30 } as const;
    expect(afterAction(oneLong, oneLong, hold, ring()).say).toBe("I'll leave it alone for half an hour. If it gets much closer, I'll call again. Anything else?");
    expect(afterAction(oneLong, null, hold, ring(), "failed").say).toContain("it may still cut the position");
    expect(afterAction(oneLong, half, hold, ring(), "stale").say).toMatch(/^The guard already acted while we were talking, so it isn't on hold\. You have 28 SOL left\./);
    expect(afterAction(oneLong, null, hold, ring(), "unsure").say).toBe("I can't tell yet whether the guard is paused. Check it on the Margin Call site. Anything else?");
  });

  it("ends on the next silence", () => {
    const done = afterAction(oneLong, half, cut, ring());
    expect(turn(done.state, { facts: half })).toMatchObject({ end: true, say: "I'll keep watching. Bye." });
  });
});

describe("one market held twice", () => {
  const isolated = { ...solLong, symbol: "SOL (isolated 1)", spoken: "isolated SOL", side: "short" as const, size: 10, distancePct: 4 };
  const facts = account([isolated, solLong]);
  const pending = (heard: string) => takeTurn({ facts, state: openCall(facts, "ask").state, heard, digits: null, scope: "anytime" }).state.pending;

  it("is told apart by name", () => {
    expect(pending("close my isolated SOL")).toMatchObject({ symbol: "SOL (isolated 1)" });
    expect(pending("close my SOL")).toMatchObject({ symbol: "SOL" });
    expect(pending("close my solana")).toMatchObject({ symbol: "SOL" });
  });

  it("keeps a key off the other one when the first closes during the call", () => {
    const left = account([{ ...isolated, spoken: "SOL" }]);
    expect(turn(openCall(facts, "ring", "SOL").state, { key: "2", facts: left })).toMatchObject({ action: null, say: "That position is already closed. Anything else?" });
    expect(takeTurn({ facts: left, state: ask(left), heard: "close my solana", digits: null, scope: "anytime" }).state.pending).toMatchObject({ symbol: "SOL (isolated 1)" });
  });
});

describe("quickAnswer", () => {
  it("answers plain questions without the phone prompts", () => {
    expect(quickAnswer("what if it goes to 75?", oneLong)).toEqual({ say: "At 75 dollars, your SOL long would be up $210. That's $453 better than now.", needsModel: false });
  });

  it("leaves open questions to the model", () => {
    expect(quickAnswer("tell me a story", oneLong)).toEqual({ say: null, needsModel: true });
    expect(quickAnswer("why am I so close to liquidation", oneLong)).toEqual({ say: "Your SOL long gets liquidated at 63 dollars 59. That's 5 percent below the price now.", needsModel: true });
  });

  it("never trades", () => {
    expect(quickAnswer("close it", oneLong).say).toContain("I can't trade for you yet");
    expect(quickAnswer("hold it for an hour", oneLong)).toEqual({ say: null, needsModel: false });
  });
});

describe("real money", () => {
  const facts = realAccount([solLong]);
  const say = (state: CallState, heard: string) => turn(state, { heard, facts });
  const press = (state: CallState, key: string) => turn(state, { key, facts });
  const asked = () => say(ring(facts), "close it");

  it("is only confirmed by 9, which no menu uses", () => {
    expect(asked().say).toBe("That closes your SOL long. It sells 56 SOL at about 66 dollars 91. This is real money, so press 9 to confirm.");
    expect(press(asked().state, "9").action).toEqual({ kind: "cut", symbol: "SOL", bps: 10_000, agreed: 56 });
  });

  it.each(["yes", "confirm", "one", "press one", "Press 1 or say yes to confirm", "yes, close it", "nine", "press nine to confirm"])("isn't confirmed by %j, whoever or whatever said it", (heard) => {
    expect(say(asked().state, heard).action).toBeNull();
  });

  it("stops asking for the key when an echo keeps saying yes", () => {
    let state = asked().state;
    for (let time = 0; time < 2; time++) {
      const again = say(state, "confirm");
      expect(again).toMatchObject({ action: null, say: "With real money I need the key. Press 9 to confirm.", state: { pending: { bps: 10_000 } } });
      state = again.state;
    }
    expect(say(state, "confirm")).toMatchObject({ action: null, say: expect.stringMatching(/^Nothing was changed\./), state: { pending: null } });
  });

  it("lets a warning's key act on a question only when both mean the same trade", () => {
    expect(press(ring(facts), "1").action).toMatchObject({ kind: "cut", bps: 5000 });
    expect(press(say(ring(facts), "cut it in half").state, "1").action).toMatchObject({ kind: "cut", bps: 5000 });
    expect(press(asked().state, "2").action).toMatchObject({ kind: "cut", bps: 10_000 });
  });

  it.each(["hold it for 20 minutes", "sell ten percent", "or three to hold"])("doesn't sell half because of a 1 pressed out of habit after %j", (heard) => {
    const question = say(ring(facts), heard);
    expect(question.state.pending).not.toBeNull();
    const pressed = press(question.state, "1");
    expect(pressed).toMatchObject({ action: null, say: expect.stringMatching(/^Okay\. Nothing was changed\. .*press 1 to cut/i), state: { pending: null } });
    expect(press(pressed.state, "1").action).toMatchObject({ kind: "cut", bps: 5000 });
  });

  it.each(["mhmm", "nine", "press nine to confirm", "okay", "hello"])("still takes the 9 after %j", (heard) => {
    const noisy = say(asked().state, heard);
    expect(noisy).toMatchObject({ action: null, say: "With real money I need the key. Press 9 to confirm.", end: false });
    expect(press(noisy.state, "9").action).toMatchObject({ bps: 10_000 });
  });

  it("says that nothing was changed when nobody presses it", () => {
    const start = turn(openCall(facts, "ask").state, { heard: "close it", facts, scope: "anytime" });
    const noisy = turn(start.state, { heard: "yes", facts, scope: "anytime" });
    const quiet = turn(noisy.state, { facts, scope: "anytime" });
    expect(quiet).toMatchObject({ end: false, say: expect.stringMatching(/^Nothing was changed\./) });
  });
});

it("takes \"keep it\" after an alert as a no, not as a hold that would pause the automatic cut", () => {
  const state: CallState = { ...ask(), because: { kind: "news", said: "SOL got down to 65 dollars." } };
  expect(turn(state, { heard: "keep it" })).toMatchObject({ action: null, end: true, state: { pending: null } });
  expect(turn(ask(), { heard: "keep it" }).state.pending).toMatchObject({ kind: "hold" });
});
