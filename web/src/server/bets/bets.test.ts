import { describe, expect, it } from "vitest";
import type { PriceMarket } from "@/core/bets/cover";
import { actOnPlay, seePlay } from "../play/play";
import { person, SOL, testServices, WALLET } from "../testServices";
import { watchPass } from "../watch/pass";
import { liveBet } from "./facts";
import { placePlayBet, sellPlayBet } from "./play";
import type { JupMarket, JupPosition } from "./schema";

const WEEK = "What price will Solana hit December 7-13?";
const dip: PriceMarket = { marketId: "m55", event: WEEK, title: "↓ 55", open: true, buyYes: 0.25, buyNo: 0.76, sellYes: 0.24, sellNo: 0.75, closesAt: null };
const market = (buyYes: number): JupMarket => ({
  marketId: "m55", title: "↓ 55", status: "open", closeTime: null, pricing: { buyYesPriceUsd: buyYes, sellYesPriceUsd: buyYes - 0.01, buyNoPriceUsd: 1 - buyYes, sellNoPriceUsd: 0.98 - buyYes },
});

/** A play account with a SOL long close to liquidation, whose phone the watcher has just rung. */
async function ringing(buyYes = 0.25) {
  const test = testServices({ quotes: [SOL], priceMarkets: [dip], markets: { m55: market(buyYes) } });
  await test.connect({ account: "play" });
  await actOnPlay(test.services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 400, price: SOL.price }, "site");
  await watchPass(test.services);
  return { ...test, call: person(test.services, test.dialled[0]) };
}

describe("cover on a call", () => {
  it("is offered after a hold, bought with play money on 1, and then counts as a bet", async () => {
    const { call, services } = await ringing();
    expect(await call.pickUp()).toContain("Press 1 to cut");
    expect(await call.press("3")).toMatch(/^Okay\. I'll leave it alone for half an hour\..* Want cover while it rides\? For \$10 of play money, I can buy a bet on Jupiter that pays \$40 if Solana dips to 55 dollars between December 7 and 13\. That's past your liquidation price, so it softens the fall but doesn't stop it\. Press 1 or say yes\.$/);
    expect(await call.press("1")).toContain("Done. You get $40 if Solana dips to 55 dollars between December 7 and 13.");
    const { account } = await seePlay(services, WALLET);
    expect(account.bets).toMatchObject([{ marketId: "m55", side: "yes", contracts: 40, costUsd: 10 }]);
    expect(account.betCashUsd).toBe(190);
    expect(account.cashUsd).toBe(1_000 - 400 * SOL.price * SOL.fee);
    expect(await call.say("how are my bets doing")).toContain("Your bet on Solana dips to 55 dollars between December 7 and 13 is worth $9.60, about even.");
  });

  it("isn't bought if the price has risen since it was offered", async () => {
    const { call, services, world } = await ringing();
    await call.pickUp();
    await call.press("3");
    world.markets.m55 = market(0.4);
    expect(await call.press("1")).toContain("I couldn't buy the cover, so nothing was changed.");
    expect((await seePlay(services, WALLET)).account.bets ?? []).toEqual([]);
  });
});

it("repeats the offer of cover instead of buying it when someone didn't catch it", async () => {
  const { call, services } = await ringing();
  await call.pickUp();
  await call.press("3");
  expect(await call.say("Sorry?")).toMatch(/^Want cover while it rides\?.* Press 1 or say yes\.$/);
  expect((await seePlay(services, WALLET)).account.bets ?? []).toEqual([]);
  expect(await call.say("yes")).toContain("Done. You get $40");
});

describe("a wallet's real bets", () => {
  const position: JupPosition = {
    pubkey: "P1", marketId: "POLY-1", isYes: true, contractsDecimal: 112.62, totalCostUsd: 57.44, avgPriceUsd: 0.51, markPriceUsd: 0.61, valueUsd: 68.7, pnlUsd: 11.26,
    payoutUsd: 112.62, claimable: false, claimed: false,
    eventMetadata: { title: "Bitcoin Up or Down - December 7, 4:30AM-4:45AM ET", isLive: true, closeTime: 1_796_636_700_000 },
    marketMetadata: { title: "Down", status: "open", result: null, closeTime: 1_796_636_700_000 },
  };

  it("are read as they are, and dropped once lost or claimed", () => {
    expect(liveBet(position)).toMatchObject({ spoken: "Down, in Bitcoin Up or Down", valueUsd: 68.7, pnlUsd: 11.26, status: "open", live: true });
    expect(liveBet({ ...position, marketMetadata: { ...position.marketMetadata!, result: "no" } })).toBeNull();
    expect(liveBet({ ...position, claimable: true })?.status).toBe("won");
    expect(liveBet({ ...position, claimable: true, claimed: true })).toBeNull();
  });
});

describe("play bets from the dashboard", () => {
  it("are placed at the market's price, and sold at what they'd fetch now", async () => {
    const { services, world } = testServices({ quotes: [SOL], priceMarkets: [dip], markets: { m55: market(0.25) } });
    expect(await placePlayBet(services, WALLET, "m55", "no", 30)).toBe(true);
    const { account } = await seePlay(services, WALLET);
    expect(account.bets).toMatchObject([{ id: "m55:no", spoken: "Solana stays above 55 dollars between December 7 and 13", contracts: 30 / 0.76 }]);
    expect(await placePlayBet(services, WALLET, "unknown", "yes", 10)).toBe(false);
    world.markets.m55 = market(0.1);
    expect(await sellPlayBet(services, WALLET, "m55:no")).toBe(true);
    const after = (await seePlay(services, WALLET)).account;
    expect(after.bets).toEqual([]);
    expect(after.betCashUsd).toBeCloseTo(200 - 30 + (30 / 0.76) * 0.88, 6);
  });
});

describe("calls about bets", () => {
  it("ring once when a play bet wins, and never about the same win again", async () => {
    const test = testServices({ quotes: [SOL], priceMarkets: [dip], markets: { m55: market(0.25) } });
    await test.connect({ account: "play" });
    expect(await placePlayBet(test.services, WALLET, "m55", "yes", 10)).toBe(true);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(0);
    test.world.markets.m55 = { ...market(0.25), status: "closed", result: "yes", pricing: null };
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(1);
    expect(await person(test.services, test.dialled[0]).pickUp()).toBe("It's Margin Call. You won $40 on Solana dips to 55 dollars between December 7 and 13. Ask me anything.");
    test.advance(10 * 60_000);
    await watchPass(test.services);
    expect(test.dialled).toHaveLength(1);
    expect((await seePlay(test.services, WALLET)).account.betCashUsd).toBe(230);
  });
});
