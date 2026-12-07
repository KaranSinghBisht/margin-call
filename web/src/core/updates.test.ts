import { describe, expect, it } from "vitest";
import { afterAction, openCall, takeTurn } from "./call";
import { classify, normalize } from "./hear/intent";
import { account, solLong } from "./testFacts";

const play = account([solLong], { source: "play" });
const hear = (heard: string, facts = play) => takeTurn({ facts, state: openCall(facts, "ask").state, heard, digits: null, scope: "anytime" });
const every = (heard: string) => {
  const intent = classify(normalize(heard));
  return intent.kind === "updates" ? intent.every : intent.kind;
};

describe("asking for a call every few hours", () => {
  it.each<[string, number | null]>([
    ["Call me every two hours.", 2], ["can you call me every 2 hours with an update", 2], ["ring me every hour", 1], ["give me a call every 3 hours", 3],
    ["update me every couple of hours", 2], ["hourly updates please", 1], ["call me every half hour", 0.5], ["call me every 30 minutes", 0.5], ["phone me every other hour", 2],
    ["stop the updates", null], ["stop calling me", null], ["no more updates", null], ["stop calling me every two hours", null], ["don't call me every hour", null],
  ])("understands %j", (heard, hours) => expect(every(heard)).toBe(hours));

  it.each(["call me when SOL hits 80", "how much funding do I pay every hour", "what happens if you call me every hour", "close it", "stop", "any updates", "hold it for two hours",
    "tell me the hourly funding", "tell me how much funding I pay every hour", "call me every time it drops 5 percent in an hour", "I'll call you with an update every two hours, but not at night", "stop the updates and close it"])(
    "doesn't hear it in %j", (heard) => expect(classify(normalize(heard)).kind).not.toBe("updates"));

  it("sets it up at once, and keeps within its limits", () => {
    expect(hear("call me every two hours")).toMatchObject({ say: "Okay.", action: { kind: "updates", everyHours: 2 } });
    expect(hear("call me every ten minutes")).toMatchObject({ say: "Once an hour is the most often I can do.", action: { everyHours: 1 } });
    expect(hear("call me every 48 hours")).toMatchObject({ say: "Every 12 hours is the longest I can leave between them.", action: { everyHours: 12 } });
    expect(hear("stop the updates")).toMatchObject({ action: { kind: "updates", everyHours: null } });
    expect(hear("call me every two hours", account([solLong], { source: "replay" })).action).toBeNull();
  });

  it("goes on with a warning where it was, and says when it failed", () => {
    const ring = openCall(play, "ring", "SOL").state;
    const done = afterAction(play, play, { kind: "updates", everyHours: 2 }, ring);
    expect(done.say).toMatch(/^I'll call you with an update every 2 hours, but not at night\. Ask me to stop whenever you like\. .*[Pp]ress 1/);
    expect(done.state).toMatchObject({ mode: "ring", warning: "SOL" });
    expect(afterAction(play, play, { kind: "updates", everyHours: 2 }, ring, "failed").say).toMatch(/^I couldn't change the updates\./);
  });
});
