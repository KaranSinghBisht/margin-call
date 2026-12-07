import { describe, expect, it } from "vitest";
import { solLong } from "@/core/testFacts";
import { addAlert } from "../alerts";
import { ringBack } from "../call/place";
import { reset } from "../app/change";
import { saveSettings } from "../line/manage";
import { actOnPlay } from "../play/play";
import { GUARD, person, SITE, SOL, testServices, WALLET } from "../testServices";
import { sessionCookie } from "../user/session";
import { watchPass } from "./pass";

type Test = ReturnType<typeof testServices>;
const close = { ...solLong, distancePct: 4.9 };

/** Changes settings the way the dashboard does. */
const change = ({ services }: Test, body: object) =>
  saveSettings(new Request(`${SITE}/api/line/settings`, { method: "POST", headers: { "content-type": "application/json", origin: SITE, host: new URL(SITE).host, cookie: sessionCookie(services, WALLET)["set-cookie"].split(";")[0] }, body: JSON.stringify(body) }), services);

describe("moving the phone from play money to real money", () => {
  it("doesn't take the play account's hold along", async () => {
    const test = testServices({ quotes: [SOL], positions: [close] });
    await test.connect({ account: "play" });
    await actOnPlay(test.services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 400, price: SOL.price }, "site");
    await watchPass(test.services);
    const first = person(test.services, test.dialled[0]);
    await first.pickUp();
    await first.press("3");
    await first.hangUp("completed", 20);
    test.advance(60_000);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(1);
    expect((await change(test, { account: "phoenix" })).status).toBe(200);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(2);
    expect(await person(test.services, test.dialled[1]).pickUp()).toContain("Your Sol long is 4.9 percent from liquidation.");
  });
});

it("rings for the first crash after starting again, even if the last call ended with a hold", async () => {
  const test = testServices({ quotes: [SOL] });
  await test.connect({ account: "play" });
  const crash = () => actOnPlay(test.services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 400, price: SOL.price }, "site");
  await crash();
  await watchPass(test.services);
  const call = person(test.services, test.dialled[0]);
  await call.pickUp();
  await call.press("3");
  await call.hangUp("completed", 20);
  test.advance(60_000);
  await watchPass(test.services);
  const again = new Request(`${SITE}/api/desk/reset`, { method: "POST", headers: { "content-type": "application/json", origin: SITE, host: new URL(SITE).host, cookie: sessionCookie(test.services, WALLET)["set-cookie"].split(";")[0] }, body: "{}" });
  expect((await reset(again, test.services)).status).toBe(200);
  await crash();
  await watchPass(test.services);
  expect(test.dialled).toHaveLength(2);
});

describe("a call about something else while a position is in danger", () => {
  it("doesn't take the line between two tries of a warning", async () => {
    const test = testServices({ positions: [close] });
    await test.connect();
    await addAlert(test.services.store, WALLET, "phoenix", { kind: "price", symbol: "SOL", spoken: "SOL", above: false, at: 70 });
    await watchPass(test.services);
    await person(test.services, test.dialled[0]).hangUp("no-answer");
    test.advance(20_000);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(1);
    test.advance(60_000);
    await watchPass(test.services);
    expect(await person(test.services, test.dialled[1]).pickUp()).toContain("Press 1 to cut");
  });

  it("warns first if the danger came after it was placed", async () => {
    const test = testServices({ positions: [{ ...solLong, distancePct: 20 }] });
    await test.connect();
    await addAlert(test.services.store, WALLET, "phoenix", { kind: "price", symbol: "SOL", spoken: "SOL", above: false, at: 70 });
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(1);
    test.world.positions = [close];
    const call = person(test.services, test.dialled[0]);
    expect(await call.pickUp()).toMatch(/4\.9 percent from liquidation\. Press 1 to cut/);
    expect(await call.press("1")).toContain("Cutting your Sol long in half now.");
  });

  it("breaks into a chat when a position gets into danger, and rings if they hang up on it", async () => {
    const test = testServices({ positions: [{ ...solLong, distancePct: 20 }] });
    await test.connect({ updates: { everyHours: 1, timeZone: "Asia/Kolkata" } });
    await watchPass(test.services);
    test.advance(3600_000);
    await watchPass(test.services);
    const call = person(test.services, test.dialled[0]);
    expect(await call.pickUp()).toContain("Here's your update.");
    test.world.positions = [close];
    expect(await call.say("What's the price?")).toMatch(/^Wait, this just changed\. Your Sol long is 4\.9 percent from liquidation\. Press 1 to cut/);
    await call.hangUp("completed", 30);
    test.advance(15_000);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(2);
  });

  it("never turns a warning about one position into one about another", async () => {
    const eth = { ...solLong, symbol: "ETH", spoken: "ether", distancePct: 20 };
    const test = testServices({ positions: [close, eth] });
    await test.connect();
    await watchPass(test.services);
    const call = person(test.services, test.dialled[0]);
    await call.pickUp();
    test.world.positions = [close, { ...eth, distancePct: 4 }];
    expect(await call.say("What's the price?")).not.toContain("Wait, this just changed.");
    expect(await call.press("1")).toContain("Cutting your Sol long in half now.");
  });

  it("says that a trade was dropped before it warns about something else", async () => {
    const eth = { ...solLong, symbol: "ETH", spoken: "ether", distancePct: 20 };
    const test = testServices({ positions: [{ ...solLong, distancePct: 21 }, eth], guard: { ...GUARD, anytime: true } });
    const line = await test.connect();
    await ringBack(test.services, WALLET, line);
    const call = person(test.services, test.dialled[0]);
    await call.pickUp();
    expect(await call.say("close my ether long")).toContain("press 9 to confirm");
    test.world.positions = [close, eth];
    expect(await call.press("1")).toMatch(/^Nothing was changed\. Wait, this just changed\. Your Sol long is 4\.9 percent from liquidation\./);
    expect(test.guard.cut).not.toHaveBeenCalled();
  });

  it("looks at a real account once a minute while nothing is near, and every time once something is", async () => {
    const test = testServices({ positions: [{ ...solLong, distancePct: 40 }] });
    await test.connect();
    const { readAccount } = test.services.phoenix;
    await watchPass(test.services);
    readAccount.mockClear();
    test.advance(15_000);
    await watchPass(test.services, true);
    expect(readAccount).not.toHaveBeenCalled();
    test.world.positions = [{ ...solLong, distancePct: 12 }];
    test.advance(45_000);
    await watchPass(test.services);
    readAccount.mockClear();
    test.advance(15_000);
    await watchPass(test.services, true);
    expect(readAccount).toHaveBeenCalled();
  });

  it("doesn't ring again about an alert that was answered with \"keep it\"", async () => {
    for (const answer of ["Keep it", "Okay, thanks"]) {
      const test = testServices({ positions: [{ ...solLong, distancePct: 20 }] });
      await test.connect();
      await addAlert(test.services.store, WALLET, "phoenix", { kind: "price", symbol: "SOL", spoken: "SOL", above: false, at: 70 });
      await watchPass(test.services);
      const call = person(test.services, test.dialled[0]);
      await call.pickUp();
      await call.say(answer);
      await call.hangUp("completed", 20);
      test.advance(5 * 60_000);
      await watchPass(test.services);
      await watchPass(test.services);
      expect(test.dialled).toHaveLength(1);
    }
  });
});

it("looks at play money less often than at real money, to save storage", async () => {
  const test = testServices({ quotes: [SOL], positions: [close] });
  await test.connect({ account: "play" });
  await actOnPlay(test.services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 400, price: SOL.price }, "site");
  expect(await watchPass(test.services, true)).toMatchObject({ lines: 1, rang: 0 });
  expect(await watchPass(test.services)).toMatchObject({ lines: 1, rang: 1 });
  await test.connect({ account: "phoenix" });
  expect(await watchPass(test.services, true)).toMatchObject({ rang: 1 });
});
