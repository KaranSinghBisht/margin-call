import { describe, expect, it } from "vitest";
import { btcShort, solLong } from "@/core/testFacts";
import { slotTime } from "../guard/slots";
import { CallRefused } from "../phone/twilio";
import { person, PHONE, send, SITE, testServices, WALLET, webhook } from "../testServices";
import { watchPass } from "../watch/pass";
import { incoming } from "./incoming";
import { ringPractice } from "./place";
import { answered } from "./turn";

const MINUTE = 60_000;
const halved = { ...solLong, size: 28, liquidationPrice: 58.97, distancePct: 11.9 };
const safe = { ...solLong, distancePct: 20 };
const critical = { ...solLong, distancePct: 1.9 };

/** A position in danger, a connected phone, and the watcher's first look. */
async function ringing(change: Parameters<typeof testServices>[0] = {}) {
  const test = testServices(change);
  await test.connect();
  const summary = await watchPass(test.services);
  return { ...test, summary, someone: person(test.services, test.dialled[0]) };
}

describe("a warning call", () => {
  it("cuts the position in half when the person presses 1", async () => {
    const { world, guard, dialled, summary, someone } = await ringing();
    world.onSent = () => void (world.positions = [halved]);
    expect(summary).toEqual({ lines: 1, rang: 1, backstops: 0, failed: 0 });
    expect(dialled[0].to).toBe(PHONE);
    expect(await someone.pickUp()).toContain("Press 1 to cut it in half, 2 to close it, or 3 to hold.");
    expect(await someone.press("1")).toContain("You have 28 Sol left.");
    expect(guard.cut).toHaveBeenCalledTimes(1);
    expect(guard.cut.mock.calls[0].slice(2, 4)).toEqual([{ bps: 5000, agreedLots: 5600n }, 4n]);
  });

  it("cuts once when Twilio sends the same key twice", async () => {
    const { services, guard, someone } = await ringing();
    await someone.pickUp();
    const url = someone.next!;
    const [first, second] = [await send(services, url, { Digits: "1" }), await send(services, url, { Digits: "1" })];
    expect(guard.cut).toHaveBeenCalledTimes(1);
    expect(second.twiml).toBe(first.twiml);
  });

  it("reads a spoken trade back, and only its own key goes ahead", async () => {
    const { guard, someone } = await ringing();
    await someone.pickUp();
    await someone.say("close it");
    await someone.say("hmm, not sure");
    expect(guard.cut).not.toHaveBeenCalled();
    await someone.say("close it");
    await someone.say("yes");
    expect(guard.cut).not.toHaveBeenCalled();
    await someone.press("9");
    expect(guard.cut.mock.calls.map((call) => call[2])).toEqual([{ bps: 10_000, agreedLots: 5600n }]);
  });

  it("says so when the guard refuses, and never claims a cut that didn't happen", async () => {
    const { someone } = await ringing({ send: () => ({ sent: false, outcome: { kind: "failed" } }) });
    await someone.pickUp();
    const heard = await someone.press("1");
    expect(heard).toContain("Nothing was changed.");
    expect(heard).not.toMatch(/\bdone\b/i);
  });

  it("doesn't ring again at once about a cut that was clearly refused", async () => {
    const refusals = [{ send: () => ({ sent: false as const, outcome: { kind: "moved" as const } }) }, { outcome: { kind: "failed" as const } }];
    for (const change of refusals) {
      const { services, dialled, someone } = await ringing(change);
      await someone.pickUp();
      expect(await someone.press("1")).toContain("Nothing was changed.");
      await someone.hangUp();
      await watchPass(services);
      expect(dialled).toHaveLength(1);
    }
  });

  it("asks again about a position that grew, and tells the guard which size was agreed", async () => {
    const { world, guard, someone } = await ringing();
    await someone.pickUp();
    world.positions = [{ ...solLong, size: 80 }];
    expect(await someone.press("1")).toContain("Your position has changed since I asked. That sells 40 Sol");
    expect(guard.cut).not.toHaveBeenCalled();
    world.positions = [{ ...solLong, size: 60 }];
    await someone.press("9");
    expect(guard.cut.mock.calls.map((call) => call[2])).toEqual([{ bps: 5000, agreedLots: 8000n }]);
  });

  it("says so when only the guard saw that the position grew", async () => {
    const { someone } = await ringing({ send: () => ({ sent: false, outcome: { kind: "changed" } }) });
    await someone.pickUp();
    expect(await someone.press("1")).toMatch(/^The position changed just now, .* Nothing was changed\./);
  });

  it("asks the guard for half an hour on the clock when the person presses 3", async () => {
    const { guard, someone } = await ringing();
    await someone.pickUp();
    expect(await someone.press("3")).toContain("I'll leave it alone for half an hour.");
    // The stand-in node measures 213 ms a slot: 8,451 slots are 30 minutes. The 4,500 of the old 400 ms would be 16.
    expect(guard.hold).toHaveBeenCalledWith(expect.objectContaining({ subaccount: 0 }), 8_451, 4n, expect.any(Number));
  });

  it("promises the shorter time when the program's 9,000 slots don't last half an hour", async () => {
    const { guard, someone } = await ringing();
    guard.slotMs.mockResolvedValue(150);
    await someone.pickUp();
    expect(await someone.press("3")).toContain("I'll leave it alone for 22 minutes.");
    expect(guard.hold).toHaveBeenCalledWith(expect.anything(), 9_000, 4n, expect.any(Number));
  });

  it("holds on the last slot time it measured when the node can't say just now, and not at all when it never could", async () => {
    const first = await ringing();
    await slotTime(first.services);
    first.guard.slotMs.mockRejectedValue(new Error("The RPC is down"));
    await first.someone.pickUp();
    expect(await first.someone.press("3")).toContain("I'll leave it alone for half an hour.");
    expect(first.guard.hold).toHaveBeenCalledWith(expect.anything(), 8_451, 4n, expect.any(Number));

    const never = await ringing();
    never.guard.slotMs.mockRejectedValue(new Error("The RPC is down"));
    await never.someone.pickUp();
    expect(await never.someone.press("3")).toContain("it may still cut the position");
    expect(never.guard.hold).not.toHaveBeenCalled();
  });

  it("only promises to hold when the guard is really paused", async () => {
    const { world, someone } = await ringing();
    await someone.pickUp();
    world.send = () => ({ sent: false, outcome: { kind: "failed" } });
    expect(await someone.press("3")).toContain("it may still cut the position");
  });

  it("reads a spoken hold back, so a switchboard can't start one", async () => {
    const { services, guard, dialled, advance, someone } = await ringing();
    await someone.pickUp();
    await someone.say("Please hold while I try to connect you");
    await someone.say("Please hold");
    await someone.hangUp();
    expect(guard.hold).not.toHaveBeenCalled();
    for (let pass = 0; pass < 6; pass++) {
      await watchPass(services);
      advance(15_000);
    }
    expect(dialled).toHaveLength(2);
  });

  it("never sounds like it traded when there's no time left to confirm, and rings again", async () => {
    const { services, guard, dialled, someone } = await ringing();
    await someone.pickUp();
    for (let question = 0; question < 6; question++) await someone.say("what's the price");
    const heard = await someone.say("close it");
    expect(heard).toBe("There's no time left to confirm that. Nothing was changed. That's all the time I have on this call. Call me back any time.");
    expect(someone.next).toBeNull();
    expect(guard.cut).not.toHaveBeenCalled();
    await someone.hangUp();
    await watchPass(services);
    expect(dialled).toHaveLength(2);
  });

  it("says when a no won't stop the guard", async () => {
    const { world, someone } = await ringing();
    await someone.pickUp();
    expect(await someone.say("don't touch it")).toContain("The guard will still step in at 2 percent. Press 3 if you want it to hold.");
    world.guard = { ...world.guard!, backstopCutBps: 0 };
    expect(await someone.say("no")).not.toContain("step in");
  });

  it("can't trade without a guard", async () => {
    const { guard, someone } = await ringing({ guard: null });
    await someone.pickUp();
    await someone.press("1");
    expect(guard.cut).not.toHaveBeenCalled();
  });

  it("turns away webhooks that Twilio didn't sign", async () => {
    const { services, guard, someone } = await ringing();
    await someone.pickUp();
    expect((await answered(webhook(someone.next!, { Digits: "1" }, "a guessed token"), services)).status).toBe(403);
    expect(guard.cut).not.toHaveBeenCalled();
  });
});

describe("the watcher", () => {
  it("leaves a safe position and a paused line alone", async () => {
    const test = testServices({ positions: [safe] });
    await test.connect();
    expect((await watchPass(test.services)).rang).toBe(0);
    const paused = testServices();
    await paused.connect({ paused: true });
    expect((await watchPass(paused.services)).rang).toBe(0);
  });

  it("tries three times, a minute apart, then goes quiet", async () => {
    const { services, dialled, advance } = await ringing();
    for (let pass = 0; pass < 80; pass++) {
      const latest = dialled.at(-1)!;
      await send(services, latest.statusCallback, { CallStatus: "no-answer" }).catch(() => undefined);
      advance(15_000);
      await watchPass(services);
    }
    expect(dialled).toHaveLength(3);
  });

  it("lets the backstop act when nobody picks up and it gets critical", async () => {
    const { services, world, guard, dialled, advance } = await ringing();
    world.positions = [critical];
    advance(15_000);
    expect((await watchPass(services)).backstops).toBe(1);
    expect(guard.backstop).toHaveBeenCalledTimes(1);
    expect(dialled).toHaveLength(1);
  });

  it("rings when the backstop was sent but never went through", async () => {
    for (const outcome of [null, { kind: "failed" }, { kind: "moved" }] as const) {
      const test = testServices({ positions: [critical], outcome });
      await test.connect();
      expect(await watchPass(test.services)).toMatchObject({ rang: 1, backstops: 0 });
      expect(test.guard.backstop).toHaveBeenCalledTimes(1);
    }
  });

  it("rings when the guard refused the backstop and the danger is still there", async () => {
    for (const kind of ["stale", "waiting", "closed"] as const) {
      const test = testServices({ positions: [critical], send: () => ({ sent: false, outcome: { kind } }) });
      await test.connect();
      expect([kind, await watchPass(test.services)]).toEqual([kind, { lines: 1, rang: 1, backstops: 0, failed: 0 }]);
    }
  });

  it("doesn't ring when someone else's backstop was faster", async () => {
    const test = testServices({ positions: [critical] });
    test.world.send = () => {
      test.world.positions = [halved];
      return { sent: false, outcome: { kind: "stale" } };
    };
    await test.connect();
    expect(await watchPass(test.services)).toMatchObject({ rang: 0, backstops: 0, failed: 0 });
  });

  it("leaves a lock alone that isn't its own any more", async () => {
    const test = testServices();
    await test.connect();
    test.placeCall.mockImplementation(async () => void (await test.services.store.set(`watching:${WALLET}`, "a later pass")));
    await watchPass(test.services);
    expect(await test.services.store.get(`watching:${WALLET}`)).toBe("a later pass");
  });

  it("rings even if the guard can't be read", async () => {
    const { summary } = await ringing({ rpcDown: true });
    expect(summary).toMatchObject({ rang: 1, failed: 0 });
  });

  it("rings again after a voicemail greeting in two pieces", async () => {
    const { services, dialled, advance, someone } = await ringing();
    await someone.pickUp();
    await someone.say("Your call has been forwarded to an automatic voice message system");
    await someone.say("At the tone, please record your message");
    await someone.hangUp();
    await watchPass(services);
    advance(MINUTE);
    await watchPass(services);
    expect(dialled).toHaveLength(2);
  });

  it("doesn't count calls that the phone company refused", async () => {
    const test = testServices();
    await test.connect();
    test.placeCall.mockRejectedValue(new CallRefused(503, null));
    for (let minute = 0; minute < 60; minute++) {
      await watchPass(test.services);
      test.advance(MINUTE);
    }
    test.placeCall.mockImplementation(async (call) => void test.dialled.push(call));
    expect((await watchPass(test.services)).rang).toBe(1);
  });

  it("stops at 30 warning calls a day for one phone, but keeps more for when it gets much worse", async () => {
    const { services, world, dialled, advance } = await ringing();
    services.config.callMinutesADay = 1_000;
    const minutes = async (count: number) => {
      for (let pass = 0; pass < count; pass++) {
        advance(MINUTE);
        await watchPass(services);
      }
    };
    await minutes(18 * 60);
    expect(dialled).toHaveLength(30);
    world.positions = [{ ...solLong, distancePct: 3.9 }];
    await minutes(60);
    expect(dialled).toHaveLength(30);
    world.positions = [{ ...solLong, distancePct: 2.5 }];
    await minutes(10);
    expect(dialled).toHaveLength(33);
  });

  it("stays on the line for a call screener, and warns the person it puts on", async () => {
    for (const guard of [undefined, null]) {
      const { someone } = await ringing(guard === null ? { guard } : {});
      await someone.pickUp();
      const asked = await someone.say("Hi, if you record your name and reason for calling, I'll see if this person is available.");
      expect(asked).toMatch(/^It's Margin Call\. Your Sol long is .* from liquidation\. Please put me through\.$/);
      await someone.say("Thanks. Please stay on the line.");
      expect(await someone.silence()).toMatch(/^It's Margin Call\. Your Sol long is/);
      expect(await someone.say("Hello?")).toMatch(/^It's Margin Call\. Your Sol long is/);
    }
  });

  it("has time left for a key after a call screener that talks a lot", async () => {
    const { guard, someone } = await ringing();
    await someone.pickUp();
    for (const heard of ["Hi", "If you record your name and reason for calling, I'll see if this person is available", "Thank you", "Please stay on the line"]) await someone.say(heard);
    await someone.silence();
    expect(await someone.say("Hello?")).toContain("Press 1 to cut it in half");
    await someone.press("1");
    expect(guard.cut).toHaveBeenCalledTimes(1);
  });

  it("leaves the warning itself on voicemail, also without a guard", async () => {
    const { someone } = await ringing({ guard: null });
    await someone.pickUp();
    expect(await someone.say("Please leave a message after the tone")).toMatch(/Your Sol long is .* from liquidation\. I'll try you again\./);
    expect(someone.next).toBeNull();
  });

  it("rings again after a machine that says thank you and goodbye", async () => {
    const { services, dialled, advance, someone } = await ringing();
    await someone.pickUp();
    await someone.say("Thank you for calling. Goodbye.");
    await someone.hangUp();
    await watchPass(services);
    advance(MINUTE);
    await watchPass(services);
    expect(dialled).toHaveLength(2);
  });

  it("gives someone who is still thinking a minute before the backstop", async () => {
    const { services, world, guard, advance, someone } = await ringing();
    await someone.pickUp();
    await someone.say("hang on, let me think");
    world.positions = [critical];
    advance(40_000);
    await watchPass(services);
    expect(guard.backstop).not.toHaveBeenCalled();
  });

  it("uses the phone's line when it's further out than the guard's, without offering keys yet", async () => {
    const test = testServices({ positions: [{ ...solLong, distancePct: 9 }] });
    await test.connect({ callLinePct: 10 });
    await watchPass(test.services);
    const someone = person(test.services, test.dialled[0]);
    expect(await someone.pickUp()).toContain("I can cut it once it's within 5 percent.");
    await someone.press("1");
    expect(test.guard.cut).not.toHaveBeenCalled();
  });

  it("rings about a separate position while the first one is on hold", async () => {
    const { services, world, dialled, advance, someone } = await ringing();
    await someone.pickUp();
    await someone.press("3");
    await someone.hangUp();
    await watchPass(services);
    world.positions = [{ ...btcShort, symbol: "BTC (isolated 1)", distancePct: 4.6 }, solLong];
    advance(15_000);
    await watchPass(services);
    expect(dialled).toHaveLength(2);
    expect(await person(services, dialled[1]).pickUp()).toContain("Your bitcoin short is 4.6 percent from liquidation.");
  });

  it("gives someone who just picked up a moment before the backstop", async () => {
    const { services, world, guard, advance, someone } = await ringing();
    await someone.pickUp();
    world.positions = [critical];
    advance(10_000);
    await watchPass(services);
    expect(guard.backstop).not.toHaveBeenCalled();
    advance(MINUTE);
    await watchPass(services);
    expect(guard.backstop).toHaveBeenCalledTimes(1);
  });

  it("counts a line it couldn't check, and rings once Phoenix is back", async () => {
    const test = testServices({ phoenixDown: true });
    await test.connect();
    expect(await watchPass(test.services)).toMatchObject({ rang: 0, failed: 1 });
    test.world.phoenixDown = false;
    expect((await watchPass(test.services)).rang).toBe(1);
  });
});

describe("other calls", () => {
  it("says that it's a practice call again to someone who missed it", async () => {
    const { services, dialled, connect } = testServices({ positions: null });
    await ringPractice(services, WALLET, await connect());
    const someone = person(services, dialled[0]);
    await someone.pickUp();
    expect(await someone.say("Hello?")).toMatch(/^This is a practice call\. It's Margin Call\./);
  });

  it("never leaves a practice warning on a machine", async () => {
    const { services, dialled, connect } = testServices({ positions: null });
    await ringPractice(services, WALLET, await connect());
    const someone = person(services, dialled[0]);
    await someone.pickUp();
    expect(await someone.say("Please say your name and why you're calling")).toBe("It's Margin Call. You asked for this call. Please put me through.");
    expect(await someone.say("They're not available. Please leave a message.")).not.toContain("liquidation");
  });

  it("practises the whole night without trading", async () => {
    const { services, guard, dialled, connect } = testServices({ positions: null });
    await ringPractice(services, WALLET, await connect());
    const someone = person(services, dialled[0]);
    expect(await someone.pickUp()).toMatch(/^This is a practice call\./);
    expect(await someone.press("1")).toContain("You have 28 Sol left.");
    expect(guard.cut).not.toHaveBeenCalled();
  });

  it("rings a connected phone back, and nobody else", async () => {
    const { services, dialled, connect, finishWork } = testServices({ positions: [safe] });
    await connect();
    const call = (From: string) => incoming(webhook(`${SITE}/api/phone/incoming`, { From }), services);
    expect(await (await call("+14155550100")).text()).toContain("<Reject");
    await finishWork();
    expect(dialled).toHaveLength(0);
    await call(PHONE);
    await finishWork();
    expect(dialled.map(({ to }) => to)).toEqual([PHONE]);
  });

  it("stays within Twilio's ten steps for a trial call", async () => {
    const { world, someone } = await ringing({ outcome: null });
    world.onSent = () => undefined;
    await someone.pickUp();
    await someone.press("1");
    expect(someone.hops).toBeLessThanOrEqual(10);
  });
});
