import { describe, expect, it } from "vitest";
import { solLong } from "@/core/testFacts";
import { getLine, type LineSettings } from "../line/lines";
import { person, testServices, WALLET } from "../testServices";
import { watchPass } from "./pass";

const HOUR = 3600_000;
const safe = { ...solLong, liquidationPrice: 40, distancePct: 40 };
/** A time zone half an hour off the hour, where the clock starts at 8:30 AM. */
const halfPast = (everyHours: number): Partial<LineSettings> => ({ updates: { everyHours, timeZone: "Asia/Kolkata" } });

async function watched(settings: Partial<LineSettings>) {
  const test = testServices({ positions: [safe] });
  await test.connect(settings);
  /** Looks once every ten minutes, and everyone who is rung hangs up. */
  const pass = async (hours: number) => {
    const before = test.dialled.length;
    for (let step = 0; step < hours * 6; step++) {
      test.advance(HOUR / 6);
      const rung = test.dialled.length;
      await watchPass(test.services);
      if (test.dialled.length > rung) await person(test.services, test.dialled[rung]).hangUp("no-answer");
    }
    return test.dialled.length - before;
  };
  await watchPass(test.services);
  return { ...test, pass };
}

describe("a call every few hours", () => {
  it("starts one interval later, and says what has changed since", async () => {
    const test = await watched(halfPast(2));
    expect(test.dialled).toHaveLength(0);
    test.advance(2 * HOUR - 60_000);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(0);
    test.advance(60_000);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(1);
    const heard = await person(test.services, test.dialled[0]).pickUp();
    expect(heard).toMatch(/^It's Margin Call\. Good morning\. Here's your update\. Your account is worth \$\S+\. That's about the same as 2 hours ago\. Your Sol long .* Anything else\?$/);
  });

  it("leaves the night alone, and catches up in the morning", async () => {
    const test = await watched(halfPast(2));
    // 8:30 AM to 10:30 PM: one every two hours or so.
    expect(await test.pass(14)).toBeGreaterThanOrEqual(6);
    // To 7:50 AM.
    expect(await test.pass(9)).toBeLessThanOrEqual(1);
    const night = test.dialled.length;
    test.advance(HOUR);
    await watchPass(test.services);
    expect(test.dialled.length).toBe(night + 1);
  });

  it("doesn't come while calls are paused, or when nobody asked for it", async () => {
    expect(await (await watched({ ...halfPast(1), paused: true })).pass(5)).toBe(0);
    expect(await (await watched({})).pass(5)).toBe(0);
  });

  it("can be set up and stopped on the phone itself, in the caller's own time zone", async () => {
    const test = await watched(halfPast(2));
    test.advance(2 * HOUR);
    await watchPass(test.services);
    const call = person(test.services, test.dialled[0]);
    await call.pickUp();
    const settings = async () => (await getLine(test.services.store, WALLET))?.settings.updates;
    expect(await call.say("Stop the updates")).toMatch(/I've stopped the updates\. I'll still call if you're in danger\. Anything else\?$/);
    expect(await settings()).toBeNull();
    expect(await call.say("Actually, call me every three hours")).toContain("I'll call you with an update every 3 hours, but not at night.");
    expect(await settings()).toEqual({ everyHours: 3, timeZone: "Asia/Kolkata" });
  });
});
