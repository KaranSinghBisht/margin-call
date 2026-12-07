import { describe, expect, it } from "vitest";
import { solLong } from "@/core/testFacts";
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
    expect(guard.cut.mock.calls[0].slice(2, 4)).toEqual([5000, 4n]);
  });

  it("cuts once when Twilio sends the same key twice", async () => {
    const { services, guard, someone } = await ringing();
    await someone.pickUp();
    const url = someone.next!;
    const [first, second] = [await send(services, url, { Digits: "1" }), await send(services, url, { Digits: "1" })];
    expect(guard.cut).toHaveBeenCalledTimes(1);
    expect(second.twiml).toBe(first.twiml);
  });

  it("reads a spoken trade back, and only a clear yes goes ahead", async () => {
    const { guard, someone } = await ringing();
    await someone.pickUp();
    await someone.say("close it");
    await someone.say("hmm, not sure");
    expect(guard.cut).not.toHaveBeenCalled();
    await someone.say("close it");
    await someone.say("yes");
    expect(guard.cut.mock.calls.map((call) => call[2])).toEqual([10_000]);
  });

  it("says so when the guard refuses, and never claims a cut that didn't happen", async () => {
    const { someone } = await ringing({ send: () => ({ sent: false, outcome: { kind: "failed" } }) });
    await someone.pickUp();
    const heard = await someone.press("1");
    expect(heard).toContain("Nothing was changed.");
    expect(heard).not.toMatch(/\bdone\b/i);
  });

  it("only promises to hold when the guard is really paused", async () => {
    const { world, someone } = await ringing();
    await someone.pickUp();
    world.send = () => ({ sent: false, outcome: { kind: "failed" } });
    expect(await someone.press("3")).toContain("it may still cut the position");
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
