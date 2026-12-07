import { describe, expect, it } from "vitest";
import { strikeOf } from "@/core/bets/names";
import { pretendMarket } from "@/core/bets/pretend";
import type { PriceMarket } from "@/core/bets/cover";
import { actOnPlay, pretend, seePlay } from "../play/play";
import { SOL, testServices, WALLET } from "../testServices";
import { withBets } from "./read";
import { buyCover, placePlayBet } from "./play";

const DAY = 24 * 3600_000;
const EVENT = "What price will Solana hit in December?";
/** What Jupiter charged on December 8, 2026, with SOL at $59.70. */
const LEVELS: [title: string, yes: number][] = [["↓ 50", 0.53], ["↓ 40", 0.21], ["↓ 30", 0.1], ["↑ 70", 0.49], ["↑ 80", 0.26]];
const LIVE = 59.7;

const market = ([title, yes]: [string, number], closesAt: number): PriceMarket => ({ marketId: title, event: EVENT, title, open: true, buyYes: yes, buyNo: 1.02 - yes, sellYes: yes - 0.02, sellNo: 0.98 - yes, closesAt });
const list = LEVELS.map((level) => market(level, 30 * DAY));
const at = (title: string, price: number) => pretendMarket(list.find((one) => one.title === title)!, list, LIVE, price);

describe("a bet in a pretend crash", () => {
  it("costs what a move of the same size costs today", () => {
    // From $47.50, $40 is as far down as $50.27 is from $59.70.
    expect(at("↓ 40", 47.5).buyYes).toBeCloseTo(0.54, 1);
    expect(at("↓ 30", 47.5).buyYes).toBeLessThan(at("↓ 40", 47.5).buyYes);
    expect(at("↑ 70", 47.5).buyYes).toBeLessThan(0.26);
    expect(at("↓ 50", LIVE).buyYes).toBeCloseTo(0.53, 2);
  });

  it("gets dearer the closer it comes, and wins when the pretend price gets there", () => {
    const prices = [59.7, 55, 50, 45, 41].map((price) => at("↓ 40", price).buyYes);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(at("↓ 40", 40)).toMatchObject({ reached: true, open: false });
    expect(at("↑ 70", 71)).toMatchObject({ reached: true });
    expect([strikeOf(EVENT, "↓ 40")?.level, at("↓ 40", 41).reached]).toEqual([40, false]);
  });

  it("pays a play account when its crash goes far enough, and not before", async () => {
    const test = testServices({ quotes: [{ ...SOL, price: LIVE }] });
    const { services } = test;
    test.world.priceMarkets = LEVELS.map((level) => market(level, services.now() + 30 * DAY));
    await actOnPlay(services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 4_000 / LIVE, price: LIVE }, "site");
    const look = async () => {
      const { account, facts } = await seePlay(services, WALLET);
      return withBets(services, WALLET, facts, account, 500);
    };
    await pretend(services, WALLET, -20.5);
    const { cover } = await look();
    expect(cover).toEqual([expect.objectContaining({ level: 40, pretend: true, beforeLiquidation: false, price: expect.closeTo(0.54, 1) })]);
    expect(await buyCover(services, WALLET, cover![0], 10, "call")).toBeUndefined();
    const bought = (await look()).bets!;
    expect(bought).toEqual([expect.objectContaining({ status: "open", payoutUsd: expect.closeTo(18.6, 0), valueUsd: expect.closeTo(9.8, 0) })]);
    await pretend(services, WALLET, -22);
    expect((await look()).bets![0].valueUsd).toBeGreaterThan(bought[0].valueUsd!);
    await pretend(services, WALLET, -34);
    expect((await look()).bets).toEqual([expect.objectContaining({ status: "won", payoutUsd: expect.closeTo(18.6, 0) })]);
    // It was hit, so it stays won when prices go back.
    await pretend(services, WALLET, 0);
    expect((await look()).bets).toEqual([expect.objectContaining({ status: "won" })]);
  });

  it("uses Jupiter's own prices as soon as the account is back at real ones", async () => {
    const test = testServices({ quotes: [{ ...SOL, price: LIVE }] });
    test.world.priceMarkets = LEVELS.map((level) => market(level, test.services.now() + 30 * DAY));
    expect(await placePlayBet(test.services, WALLET, "↓ 50", "yes", 10)).toBe(true);
    const { account } = await seePlay(test.services, WALLET);
    expect(account.bets![0].contracts).toBeCloseTo(10 / 0.53, 1);
  });
});
