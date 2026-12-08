import { describe, expect, it } from "vitest";
import { menu, openCall, outOfTime, takeTurn, tookPart } from "./call";
import { empty, oneLong } from "./testFacts";
import type { AccountFacts, CallState, Scope, TurnOutput } from "./types";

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

  it("tells someone who comes to the phone later what it's about, but not after every yes", () => {
    const warned = openCall(oneLong, "ring", "SOL", "none");
    const chat = takeTurn({ facts: oneLong, state: warned.state, heard: "what's the price", digits: null, scope: "none" }).state;
    const says = (heard: string) => takeTurn({ facts: oneLong, state: chat, heard, digits: null, scope: "none" }).say;
    expect(says("Hello?")).toBe(warned.say);
    expect(says("yeah")).not.toContain("liquidation");
  });

  it("never takes someone who wants a cut for a machine, not even after a pause", () => {
    for (const state of [ring(), turn(ring(), { heard: "hang on" }).state]) {
      for (const heard of ["I can't get to my laptop, close it", "Phoenix is not available, close it"]) expect(turn(state, { heard }).state.pending).toMatchObject({ kind: "cut", bps: 10_000 });
      for (const heard of ["Is the guard switched off?", "Phoenix is unavailable", "I can't get to my laptop"]) expect([heard, turn(state, { heard }).end]).toEqual([heard, false]);
    }
  });

  it("still answers questions after someone asks for a moment", () => {
    const waiting = turn(ring(), { heard: "hang on" }).state;
    expect(turn(waiting, { heard: "tell me a story" }).needsModel).toBe(true);
    expect(turn(waiting, {}).say).toBe(openCall(oneLong, "ring", "SOL").say);
  });

  it("only tells a machine what is true when the position has closed since", () => {
    const state = openCall(empty, "ring", "SOL").state;
    const says = (heard: string) => takeTurn({ facts: empty, state, heard, digits: null, scope: "none" }).say;
    expect(says("Please say your name")).toBe("It's Margin Call. The position I was calling about is closed. Please put me through.");
    expect(says("Please leave a message")).toBe("It's Margin Call. The position I was calling about is closed.");
  });

  it("leaves a message on voicemail and hangs up", () => {
    const greeting = "Hi, you've reached Sam, please leave a message after the tone";
    expect(turn(ring(), { heard: greeting })).toMatchObject({ end: true, action: null, say: "It's Margin Call. Your SOL long is 5 percent from liquidation. I'll try you again." });
    expect(tookPart({ heard: greeting, digits: null })).toBe(false);
  });

  it("knows a person from a machine", () => {
    expect(tookPart({ heard: null, digits: "3" })).toBe(true);
    for (const heard of ["how am I doing", "close it", "two", "no", "don't touch it"]) expect([heard, tookPart({ heard, digits: null })]).toEqual([heard, true]);
    for (const heard of ["", "hello", "bye", ...MACHINES]) expect([heard, tookPart({ heard, digits: null })]).toEqual([heard, false]);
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

  it("doesn't offer keys that no longer work", () => {
    const facts: AccountFacts = { ...oneLong, source: "play" };
    const unclear = turn(turn(ring(), { heard: "close it", facts }).state, { heard: "hmm, not sure", facts });
    expect(unclear.say).toContain("Press 1 to cut your SOL long in half");
    for (const last of [unclear, turn(ring(), { heard: "what's the price" }), { ...unclear, say: `It depends.${menu(ring(), oneLong)}` }]) expect(outOfTime(last).say).not.toContain("Press");
  });

  it("says that the guard still acts after a no and a goodbye to a read-back", () => {
    const asked = turn(ring(), { heard: "close it" }).state;
    const bye = takeTurn({ facts: oneLong, state: asked, heard: "no, bye", digits: null, scope: "danger", actLinePct: 2 });
    expect(bye).toMatchObject({ end: true, action: null });
    expect(bye.say).toContain("The guard will still step in at 2 percent.");
  });

  it("takes please hold for a request to wait", () => {
    expect(turn(ring(), { heard: "Please hold" })).toMatchObject({ say: "Take your time. Press 3 if you want it to hold.", state: { pending: null, misses: -1 } });
    expect(turn(ring(), { heard: "please hold it" }).state.pending).toEqual({ kind: "hold", minutes: 30 });
    expect(turn(ring(), { heard: "please hold for 20 minutes" }).state.pending).toEqual({ kind: "hold", minutes: 20 });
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
    expect(turn(first.state, { key: "3" }).action).toEqual({ kind: "hold", minutes: 30 });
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
