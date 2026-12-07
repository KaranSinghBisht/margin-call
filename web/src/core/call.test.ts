import { describe, expect, it } from "vitest";
import { afterAction, menu, openCall, outOfTime, quickAnswer, takeTurn, tookPart } from "./call";
import { account, btcShort, empty, oneLong, solLong, twoPositions } from "./testFacts";
import type { AccountFacts, CallState, PositionScope, Scope, TurnOutput } from "./types";

const ring = (facts: AccountFacts = oneLong) => openCall(facts, "ring", "SOL").state;
const ask = (facts: AccountFacts = oneLong) => openCall(facts, "ask").state;

interface Said { heard?: string; key?: string; facts?: AccountFacts; scope?: Scope }
const turn = (state: CallState, { heard, key, facts = oneLong, scope = "danger" }: Said): TurnOutput =>
  takeTurn({ facts, state, heard: heard ?? null, digits: key ?? null, scope });

/** What voicemail, phone networks and call screeners say, often in several pieces. */
const MACHINES = [
  "Your call has been forwarded to an automatic voice message system", "At the tone, please record your message",
  "When you have finished recording, you may hang up or press 1 for more options", "The person you're trying to reach is not available",
  "The person you are calling is unavailable right now. Please try again later", "The number you have dialed is not in service",
  "The number you are calling is currently switched off", "The subscriber you have dialled is not reachable at the moment",
  "The person you are speaking with has put your call on hold. Please stay on the line", "Please hold while I try to connect you",
  "Hi, if you record your name and reason for calling, I'll see if this person is available", "One moment please", "Please stay on the line",
  "Go ahead and say your name, and why you're calling", "Please state your name after the tone, and we will try to connect you",
  "Sorry, the mailbox is full. Goodbye", "Hi, this is Sam. I can't take your call right now, so leave your name and number",
  "The customer you are calling is busy. Please try again later", "You may hang up now",
];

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
    ["3", { kind: "hold", minutes: 60 }, "Okay."],
  ])("key %s acts at once", (key, action, say) => {
    expect(turn(ring(), { key })).toMatchObject({ action, say, end: false });
  });

  it.each(["0", "4", "9", "*", "#"])("key %s does nothing", (key) => expect(turn(ring(), { key }).action).toBeNull());

  it("stay on the position the phone rang for, whatever was asked in between", () => {
    const asked = turn(ring(twoPositions), { heard: "what's bitcoin at", facts: twoPositions });
    expect(asked.say).toBe("Bitcoin is at $97,124. Press 1 to cut your SOL long in half, 2 to close it, or 3 to hold.");
    expect(turn(asked.state, { key: "1", facts: twoPositions }).action).toEqual({ kind: "cut", symbol: "SOL", bps: 5000 });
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
    expect(turn(proposed().state, { heard }).action).toEqual({ kind: "cut", symbol: "SOL", bps: 5000 });
  });

  it("key 1 confirms, and every other key cancels", () => {
    expect(turn(proposed("close it").state, { key: "1" }).action).toEqual({ kind: "cut", symbol: "SOL", bps: 10_000 });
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
  it("is read back like a trade, and capped at an hour", () => {
    const asked = turn(ring(), { heard: "hold it for 20 minutes" });
    expect(asked).toMatchObject({ action: null, say: "That leaves it alone for 20 minutes. Press 1 or say yes to confirm." });
    for (const answer of [{ heard: "yes" }, { heard: "yes, hold it" }, { heard: "yes, hold it for 20 minutes" }, { key: "1" }]) {
      expect(turn(asked.state, answer).action).toEqual({ kind: "hold", minutes: 20 });
    }
    expect(turn(asked.state, { heard: "yes, hold it for 30 minutes" })).toMatchObject({ action: null, state: { pending: { minutes: 30 } } });
    expect(turn(ring(), { heard: "hold for three hours" })).toMatchObject({
      state: { pending: { minutes: 60 } }, say: "An hour is the longest I can hold. That leaves it alone for an hour. Press 1 or say yes to confirm.",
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
    const hold = { kind: "hold", minutes: 60 } as const;
    expect(afterAction(oneLong, oneLong, hold, ring()).say).toBe("I'll leave it alone for an hour. If it gets much closer, I'll call again. Anything else?");
    expect(afterAction(oneLong, null, hold, ring(), "failed").say).toContain("it may still cut the position");
    expect(afterAction(oneLong, null, hold, ring(), "unsure").say).toBe("I can't tell yet whether the guard is paused. Check it on the Margin Call site. Anything else?");
  });

  it("ends on the next silence", () => {
    const done = afterAction(oneLong, half, cut, ring());
    expect(turn(done.state, { facts: half })).toMatchObject({ end: true, say: "I'll keep watching. Bye." });
  });
});

describe("silence, voicemail and endings", () => {
  it("asks once, then ends without changing anything", () => {
    const first = turn(ring(), {});
    expect(first).toMatchObject({ end: false, say: "Are you there? Press 1 to cut it in half, 2 to close it, or 3 to hold." });
    expect(turn(first.state, {})).toMatchObject({ end: true, action: null, say: "I didn't hear anything, so nothing was changed. I'll keep watching." });
  });

  it("starts over for a hello that talked over the opening", () => {
    expect(turn(ring(), { heard: "Hello?" }).say).toBe(openCall(oneLong, "ring", "SOL").say);
    expect(turn(ask(), { heard: "Hello?" }).say).toBe(openCall(oneLong, "ask").say);
  });

  it("leaves a message on voicemail and hangs up", () => {
    const greeting = "Hi, you've reached Sam, please leave a message after the tone";
    expect(turn(ring(), { heard: greeting })).toMatchObject({ end: true, action: null, say: "It's Margin Call. Your SOL long is 5 percent from liquidation. I'll try you again." });
    expect(tookPart({ heard: greeting, digits: null })).toBe(false);
  });

  it("knows a person from a machine", () => {
    expect(tookPart({ heard: null, digits: "3" })).toBe(true);
    for (const heard of ["how am I doing", "close it", "two", "no", "don't touch it", "bye"]) expect([heard, tookPart({ heard, digits: null })]).toEqual([heard, true]);
    for (const heard of ["", "hello", ...MACHINES]) expect([heard, tookPart({ heard, digits: null })]).toEqual([heard, false]);
  });

  it("never trades or holds for a machine, whatever it says first", () => {
    for (const heard of MACHINES) expect([heard, turn(ring(), { heard }).action]).toEqual([heard, null]);
  });

  it("doesn't hang up on an okay during a ring", () => {
    expect(turn(ring(), { heard: "okay" })).toMatchObject({ end: false, say: "Press 1 to cut it in half, 2 to close it, or 3 to hold." });
    expect(turn(ask(), { heard: "okay thanks" })).toMatchObject({ end: true, say: "Okay. I'll keep watching. Bye." });
  });

  it("runs out of time after the last answer, without a question", () => {
    expect(outOfTime(turn(ask(), { heard: "what's the price" }))).toMatchObject({
      end: true, say: "SOL is at 66 dollars 91. That's all the time I have on this call. Call me back any time.",
    });
  });

  it("doesn't sound like it traded when there's no time left to confirm", () => {
    for (const heard of ["close it", "cut it in half", "hold it"]) {
      expect(outOfTime(turn(ring(), { heard }))).toMatchObject({
        end: true, action: null, state: { pending: null },
        say: "There's no time left to confirm that. Nothing was changed. That's all the time I have on this call. Call me back any time.",
      });
    }
  });

  it("says that a no doesn't stop the guard, and offers to hold", () => {
    const no = (state: CallState, heard = "don't touch it") => takeTurn({ facts: oneLong, state, heard, digits: null, scope: "danger", actLinePct: 2 });
    const first = no(ring());
    expect(first).toMatchObject({ end: false, say: "Okay. Nothing was changed. The guard will still step in at 2 percent. Press 3 if you want it to hold." });
    expect(turn(first.state, { key: "3" }).action).toEqual({ kind: "hold", minutes: 60 });
    const bye = "Okay. Nothing was changed. The guard will still step in at 2 percent. I'll keep watching. Bye.";
    expect(no(first.state)).toMatchObject({ end: true, say: bye });
    expect(no(ring(), "goodbye")).toMatchObject({ end: true, say: bye });
    expect(turn(ring(), { heard: "don't touch it" })).toMatchObject({ end: true, say: "Okay. Nothing was changed. I'll keep watching. Bye." });
  });

  it("keeps the menu the site relies on", () => {
    expect(menu(ring())).toBe(" Press 1 to cut it in half, 2 to close it, or 3 to hold.");
    expect(menu(ring(), oneLong)).toBe(" Press 1 to cut your SOL long in half, 2 to close it, or 3 to hold.");
    expect(menu(ask())).toBe(" Anything else?");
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
  });

  it("never trades", () => {
    expect(quickAnswer("close it", oneLong).say).toContain("I can't trade for you yet");
    expect(quickAnswer("hold it for an hour", oneLong)).toEqual({ say: null, needsModel: false });
  });
});
