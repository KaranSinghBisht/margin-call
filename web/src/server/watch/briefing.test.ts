import { describe, expect, it } from "vitest";
import { briefing, greetingAt } from "@/core/speak/briefing";
import { account, solLong } from "@/core/testFacts";
import { person, START, testServices } from "../testServices";
import { isTimeZone, localTime } from "./briefing";
import { watchPass } from "./pass";

const safe = { ...solLong, liquidationPrice: 40, distancePct: 40 };

describe("the briefing's words", () => {
  it("greets for the time of day, then says where everything stands", () => {
    expect([greetingAt(7 * 60), greetingAt(13 * 60), greetingAt(21 * 60)]).toEqual(["Good morning", "Good afternoon", "Good evening"]);
    expect(briefing(account([safe]), { greeting: "Good morning" })).toBe("Good morning. Here's your briefing. Your account is worth $257. Your SOL long is down $243, and it's 40 percent from liquidation.");
    expect(briefing(account([], { equityUsd: 500 }), { greeting: "Hello" })).toBe("Hello. Here's your briefing. You have no open positions. Your account is worth $500.");
  });

  it("knows time zones, and refuses made-up ones", () => {
    expect(isTimeZone("Asia/Kolkata")).toBe(true);
    expect(isTimeZone("Nowhere/Land")).toBe(false);
    // START is 03:00 UTC on Dec 7: 8:30 AM at UTC+5:30.
    expect(localTime(START, "Asia/Kolkata")).toEqual({ date: "2026-12-07", minute: 8 * 60 + 30 });
  });
});

describe("the daily briefing call", () => {
  it("rings at the time picked, once a day", async () => {
    const test = testServices({ positions: [safe] });
    await test.connect({ briefing: { minute: 8 * 60 + 20, timeZone: "Asia/Kolkata" } });
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(1);
    expect(await person(test.services, test.dialled[0]).pickUp()).toMatch(/^It's Margin Call\. Good morning\. Here's your briefing\. Your account is worth .* Anything else\?$/);
    test.advance(30 * 60_000);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(1);
  });

  it("doesn't ring before its time, or hours late", async () => {
    const early = testServices({ positions: [safe] });
    await early.connect({ briefing: { minute: 9 * 60, timeZone: "Asia/Kolkata" } });
    await watchPass(early.services);
    const late = testServices({ positions: [safe] });
    await late.connect({ briefing: { minute: 5 * 60, timeZone: "Asia/Kolkata" } });
    await watchPass(late.services);
    expect([early.dialled.length, late.dialled.length]).toEqual([0, 0]);
  });
});
