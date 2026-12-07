import { describe, expect, it, vi } from "vitest";
import { betsSummary } from "@/core/bets/speak";
import { solLong } from "@/core/testFacts";
import { person, START, testServices, WALLET } from "../../testServices";
import { watchPass } from "../../watch/pass";
import { walletBets } from "../read";
import { forVisitor, openIn, openTo } from "./countries";
import { soonQuotes, worldName } from "./facts";
import { worldReader, type World } from "./reader";

/** As World answered on December 7, 2026. */
const ISLANDERS = { marketTicker: "WXNHL-26DEC07COLNYI-NISL", eventTicker: "WXNHL-26DEC07COLNYI", marketTitle: "NY Islanders", shortTitle: "NHL", outcome: "yes", outcomeMint: "mint-a", size: "10513853", avgEntryPrice: "0.4557793417884005036022474349", costBasisUsd: "4791997", markPrice: "0.40507750", marketValueUsd: "4258925.28860750", unrealizedPnlUsd: "-533071.71139250", status: "active" };
const DUCKS = { kind: "redeem", signature: "sig", eventIndex: 0, blockTimestamp: START / 1000 - 600, marketTicker: "WXNHL-26DEC07WPGANA-ADUC", eventTicker: "WXNHL-26DEC07WPGANA", marketTitle: "ANA Ducks", outcome: "yes", outcomeMint: "mint-b", outcomeAmount: "4163096", totalUsd: "4163096", avgEntryPrice: "0.1682159143099270350719752799", realizedPnlUsd: "3462797.0000000000000000000002" };
const HOUR = { ticker: "WXSOL60M-60", status: "active", yesSubTitle: "Price to beat: $60.10", yesBid: "0.90439893", yesAsk: "0.99544205", openTime: START / 1000 - 1_440, closeTime: START / 1000 + 2_160 };
const TITLES: Record<string, string> = { "WXNHL-26DEC07COLNYI": "COL Avalanche vs NY Islanders", "WXNHL-26DEC07WPGANA": "WPG Jets vs ANA Ducks" };

function fakeWorld(rows: { positions?: object[]; activity?: object[] } = {}) {
  const send = vi.fn(async (input: string | URL | Request) => {
    const { pathname } = new URL(String(input));
    if (pathname.endsWith("/positions")) return Response.json({ positions: rows.positions ?? [ISLANDERS] });
    if (pathname.endsWith("/activity")) return Response.json({ activity: rows.activity ?? [{ ...DUCKS, kind: "swap", signature: "x" }, DUCKS] });
    if (pathname.endsWith("/events")) return Response.json({ events: [{ ticker: "WXSOL60M", title: "SOL Up or Down - 60 Minutes", markets: [HOUR] }] });
    return Response.json({ ticker: pathname.split("/").at(-1), title: TITLES[pathname.split("/").at(-1)!] });
  });
  return { send, world: worldReader({ baseUrl: "https://world.example", apiKey: "a key" }, () => START, send as typeof fetch) };
}

describe("World's bets", () => {
  it("are read with the key, and named the way they're said", async () => {
    const { world, send } = fakeWorld();
    const bets = await world.bets(WALLET);
    expect(send.mock.calls[0]).toEqual([`https://world.example/api/v1/positions?wallet=${WALLET}`, expect.objectContaining({ headers: { "x-api-key": "a key" } })]);
    expect(bets).toEqual([
      expect.objectContaining({ id: "mint-a", venue: "World", spoken: "NY Islanders, in COL Avalanche vs NY Islanders", status: "open", valueUsd: expect.closeTo(4.26, 2), pnlUsd: expect.closeTo(-0.53, 2), payoutUsd: expect.closeTo(10.51, 2) }),
      expect.objectContaining({ id: "sig:0", venue: "World", spoken: "ANA Ducks, in WPG Jets vs ANA Ducks", status: "won", payoutUsd: expect.closeTo(4.16, 2), decidedAt: START - 600_000 }),
    ]);
    expect(betsSummary({ bets })).toMatch(/^Your World bet on NY Islanders, in COL Avalanche vs NY Islanders is worth \$4\.26, down 53 cents\. You won \$4\.16 on World, with ANA Ducks/);
  });

  it("wait for their result once the market is decided, and don't need a title or a price", async () => {
    const decided = await fakeWorld({ positions: [{ ...ISLANDERS, status: "determined" }], activity: [] }).world.bets(WALLET);
    expect(betsSummary({ bets: decided })).toContain("is waiting for its result");
    const unpriced = await fakeWorld({ positions: [{ ...ISLANDERS, markPrice: undefined, marketValueUsd: undefined, unrealizedPnlUsd: undefined, eventTicker: "unknown", status: "inactive" }], activity: [] }).world.bets(WALLET);
    expect(unpriced[0]).toMatchObject({ price: null, valueUsd: null, unpriced: true });
  });

  it.each([
    [null, "SOL price up in next 60 mins?", true, "SOL going up within an hour"],
    ["BTC Up or Down - 15 Minutes", "BTC price up in next 15 mins?", false, "BTC going down within 15 minutes"],
    ["F1 Champion", "Does Lewis Hamilton win Formula 1 2026 Drivers' Championship?", true, "yes on Does Lewis Hamilton win Formula 1 2026 Drivers' Championship"],
    ["PSG vs Aston Villa", "Draw", false, "against Draw, in PSG vs Aston Villa"],
  ])("%s / %s", (event, market, yes, spoken) => expect(worldName(event, market, yes)).toBe(spoken));

  it("come with Jupiter's, and either can fail without the other", async () => {
    const { services, jupiter } = testServices();
    const { world } = fakeWorld();
    expect(await walletBets({ ...services, world }, WALLET, 500)).toHaveLength(2);
    jupiter.positions.mockRejectedValue(new Error("down"));
    expect(await walletBets({ ...services, world }, WALLET, 500)).toHaveLength(2);
    expect(await walletBets(services, WALLET, 500)).toBeUndefined();
  });
});

describe("where World isn't available", () => {
  it.each(["US", "GB", "DE", "FR", "AU", "JP", "SG"])("%s is closed", (country) => expect(openIn(country)).toBe(false));
  it.each(["IN", "BR", "IL", "CH", "AE"])("%s is open", (country) => expect(openIn(country)).toBe(true));
  it("goes by the number on the phone", () => {
    expect(["+919876543210", "+5511987654321", "+972501234567"].map(openTo)).toEqual([true, true, true]);
    expect(["+12125550123", "+447400123456", "+4915112345678", "", "garbage"].map(openTo)).toEqual([false, false, false, false, false]);
  });

  it("goes by the visitor's place on the site, and stays closed when that's unknown", () => {
    const services = { ...testServices().services, world: fakeWorld().world };
    const from = (country?: string) => forVisitor(new Request("https://margin-call.example", country ? { headers: { "x-vercel-ip-country": country } } : {}), services).world;
    expect(from("IN")).not.toBeNull();
    expect([from("US"), from()]).toEqual([null, null]);
  });
});

describe("a phone that's about the real account", () => {
  const safe = { ...solLong, liquidationPrice: 40, distancePct: 40 };
  const connected = async (world: World, phone?: string) => {
    const test = testServices({ positions: [safe] });
    test.services.world = world;
    await test.connect({}, WALLET, phone);
    await watchPass(test.services);
    return test;
  };
  const bet = { id: "a", marketId: "a", spoken: "ANA Ducks, in WPG Jets vs ANA Ducks", side: "yes" as const, venue: "World" as const, contracts: 20, avgPrice: 0.4, price: 0.5, costUsd: 8, valueUsd: 10, pnlUsd: 2, payoutUsd: 20, status: "open" as const, live: false, closesAt: null };

  it("rings when a bet on World wins, and knows World's odds", async () => {
    const world = { bets: vi.fn<World["bets"]>(async () => [bet]), soon: vi.fn<World["soon"]>(async () => soonQuotes([{ ticker: "a", title: "SOL Up or Down - 60 Minutes", markets: [{ ...HOUR, yesBid: 0.9, yesAsk: 0.99, openTime: START - 1, closeTime: START + 30 * 60_000 }] }], START)) };
    const test = await connected(world);
    expect(test.dialled).toHaveLength(0);
    world.bets.mockResolvedValue([{ ...bet, id: "won", status: "won", price: null, valueUsd: null, decidedAt: START }]);
    test.advance(15_000);
    await watchPass(test.services);
    const call = person(test.services, test.dialled[0]);
    expect(await call.pickUp()).toContain("You won $20 on World, with Ana Ducks, in WPG Jets vs Ana Ducks.");
    expect(await call.say("What are the odds SOL goes up in the next hour?")).toMatch(/^On World, traders give Sol a 9[45] percent chance of being at or above 60 dollars 10 in 30 minutes\./);
    expect(await call.say("Will it go down in the next hour?")).toMatch(/^I can't predict prices\. On World, traders give Sol a [56] percent chance of being below 60 dollars 10/);
  });

  it("keeps what it knew while a market doesn't answer, so nothing is news twice and no swing is lost", async () => {
    const world = { bets: vi.fn<World["bets"]>(async () => [bet]), soon: vi.fn<World["soon"]>(async () => []) };
    const test = await connected(world);
    world.bets.mockRejectedValue(new Error("down"));
    test.advance(60_000);
    await watchPass(test.services);
    world.bets.mockResolvedValue([{ ...bet, price: 0.75, valueUsd: 15, pnlUsd: 7 }]);
    test.advance(60_000);
    await watchPass(test.services);
    expect(await person(test.services, test.dialled[0]).pickUp()).toContain("has moved from 50 cents to 75 cents a contract");
  });

  it("never asks World for a phone in a country where it's closed", async () => {
    const world = { bets: vi.fn<World["bets"]>(async () => [bet]), soon: vi.fn<World["soon"]>(async () => []) };
    const test = await connected(world, "+12125550123");
    test.advance(15_000);
    await watchPass(test.services);
    expect([world.bets, world.soon].map((ask) => ask.mock.calls.length)).toEqual([0, 0]);
  });
});

it("answers at once from what it knows, and gets the news meanwhile", async () => {
  let time = START;
  let price = "0.40";
  const send = vi.fn(async (input: string | URL | Request) => {
    const { pathname } = new URL(String(input));
    return Response.json(pathname.endsWith("/positions") ? { positions: [{ ...ISLANDERS, markPrice: price }] } : pathname.endsWith("/activity") ? { activity: [] } : { ticker: "a", title: "a" });
  });
  const world = worldReader({ baseUrl: "https://world.example", apiKey: "a key" }, () => time, send as typeof fetch);
  const seen = async () => (await world.bets(WALLET))[0].price;
  expect(await seen()).toBe(0.4);
  price = "0.50";
  time += 30_000;
  expect(await seen()).toBe(0.4);
  await vi.waitFor(async () => expect(await seen()).toBe(0.5));
  price = "0.60";
  time += 5 * 60_000;
  expect(await seen()).toBe(0.6);
});
