import { describe, expect, it } from "vitest";
import { solLong } from "@/core/testFacts";
import { deskOf } from "../app/desk";
import { CallRefused } from "../phone/twilio";
import { actOnPlay } from "../play/play";
import { person, SOL, testServices, WALLET } from "../testServices";
import { watchPass } from "../watch/pass";
import { countEnded, countPlaced, mayWarn, openToday, secondsLeft, spend } from "./credits";

const close = { ...solLong, distancePct: 4 };
const day = ({ services }: ReturnType<typeof testServices>, pool: string) => services.store.get<number>(`talked-all:${pool}:2026-12-07`);

describe("the minutes everyone shares", () => {
  it("count each call when it's placed, and the rest of it when it ends, once", async () => {
    const test = testServices({ positions: [close] });
    const line = await test.connect();
    await watchPass(test.services);
    expect(await day(test, "real")).toBe(60);
    const call = person(test.services, test.dialled[0]);
    await call.pickUp();
    await call.hangUp("completed", 150);
    await call.hangUp("completed", 150);
    expect(await day(test, "real")).toBe(150);
    // A warning about real money doesn't use up the phone's free minutes, or the play money's share of the day.
    expect(await secondsLeft(test.services.store, line)).toBe(20 * 60);
    expect(await day(test, "play")).toBeNull();
  });

  it("are given back for calls that were refused or not answered", async () => {
    const test = testServices({ positions: [close] });
    await test.connect();
    await watchPass(test.services);
    await person(test.services, test.dialled[0]).hangUp("no-answer");
    expect(await day(test, "real")).toBe(0);
    test.placeCall.mockRejectedValueOnce(new CallRefused(400, 21211));
    test.advance(5 * 60_000);
    await watchPass(test.services);
    expect(await day(test, "real")).toBe(0);
  });

  it("can't be used up by others before a phone has had its own share of real warnings, or when it's urgent", async () => {
    const test = testServices({ positions: [close] });
    const line = await test.connect();
    const talk = (phoneIndex: string, minutes: number) => countEnded(test.services, { pool: "real", phoneIndex }, minutes * 60);
    await talk("someone else", 40);
    expect(await openToday(test.services, "real")).toBe(false);
    expect(await mayWarn(test.services, line, false)).toBe(true);
    await talk(line.phoneIndex, 12);
    expect(await mayWarn(test.services, line, false)).toBe(false);
    expect(await mayWarn(test.services, line, true)).toBe(true);
  });

  it("run out for play money without stopping warnings about real money, and start again the next day", async () => {
    const full = async (account: "play" | "phoenix") => {
      const test = testServices({ quotes: [SOL], positions: [close] });
      await test.connect({ account });
      if (account === "play") await actOnPlay(test.services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 400, price: SOL.price }, "site");
      await countPlaced(test.services, { pool: "play", phoneIndex: null });
      await countEnded(test.services, { pool: "play", phoneIndex: null }, 30 * 60);
      expect(await openToday(test.services, "play")).toBe(false);
      await watchPass(test.services);
      return test;
    };
    const play = await full("play");
    expect(play.dialled).toHaveLength(0);
    expect((await full("phoenix")).dialled).toHaveLength(1);
    play.advance(24 * 3600_000);
    expect(await openToday(play.services, "play")).toBe(true);
  });
});

it("lets the page ring when the phone has no minutes left, or the day has none", async () => {
  const test = testServices({ quotes: [SOL] });
  const line = await test.connect({ account: "play" });
  const rings = async () => (await deskOf(test.services, WALLET)).phoneRings;
  expect(await rings()).toBe(true);
  await countEnded(test.services, { pool: "play", phoneIndex: null }, 31 * 60);
  expect(await rings()).toBe(false);
  test.advance(24 * 3600_000);
  expect(await rings()).toBe(true);
  await spend(test.services.store, line.phoneIndex, 20 * 60);
  expect(await rings()).toBe(false);
});

it("stops even urgent calls to one phone after an hour a day, which nobody needs", async () => {
  const test = testServices({ positions: [close] });
  const line = await test.connect();
  await countEnded(test.services, { pool: "real", phoneIndex: line.phoneIndex }, 59 * 60);
  expect(await mayWarn(test.services, line, true)).toBe(true);
  await countEnded(test.services, { pool: "real", phoneIndex: line.phoneIndex }, 3 * 60);
  expect(await mayWarn(test.services, line, true)).toBe(false);
});
