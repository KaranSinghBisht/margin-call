import { describe, expect, it } from "vitest";
import { solLong } from "@/core/testFacts";
import { actOnPlay } from "../play/play";
import { person, SOL, testServices, WALLET } from "../testServices";
import { watchPass } from "../watch/pass";
import { countPlaced, countTalked, openToday } from "./credits";

describe("the minutes everyone shares", () => {
  it("count each call when it's placed, and the rest of it when it ends", async () => {
    const { services, connect, dialled, guard } = testServices({ positions: [{ ...solLong, distancePct: 4 }] });
    await connect();
    await watchPass(services);
    expect(guard.cut).not.toHaveBeenCalled();
    const day = () => services.store.get<number>("talked-all:2026-12-07");
    expect(await day()).toBe(60);
    const call = person(services, dialled[0]);
    await call.pickUp();
    await call.hangUp("completed", 150);
    await call.hangUp("completed", 150);
    expect(await day()).toBe(150);
  });

  it("stop play-money calls for the day, but never a warning about real money", async () => {
    const full = async (account: "play" | "phoenix") => {
      const test = testServices({ quotes: [SOL], positions: [{ ...solLong, distancePct: 4 }] });
      await test.connect({ account });
      if (account === "play") await actOnPlay(test.services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 400, price: SOL.price }, "site");
      await countPlaced(test.services);
      await countTalked(test.services, 30 * 60);
      expect(await openToday(test.services)).toBe(false);
      await watchPass(test.services);
      return test;
    };
    const play = await full("play");
    expect(play.dialled).toHaveLength(0);
    expect((await full("phoenix")).dialled).toHaveLength(1);
    play.advance(24 * 3600_000);
    expect(await openToday(play.services)).toBe(true);
  });
});
