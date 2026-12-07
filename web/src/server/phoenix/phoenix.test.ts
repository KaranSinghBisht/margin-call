import { describe, expect, it, vi } from "vitest";
import { toAccount, type Market } from "./facts";
import keys from "./fixtures/keys.json";
import marketRows from "./fixtures/markets.json";
import noAccount from "./fixtures/no-account.json";
import trader from "./fixtures/trader.json";
import { spokenName } from "./names";
import { phoenixReader } from "./reader";
import { traderState } from "./schema";

const NOW = 1_796_300_000_000;
const markets = new Map<string, Market>(
  marketRows.map((row) => [row.symbol, { ...row, spoken: spokenName(row.symbol, row.metadata.name, row.metadata.assetClass), orderbook: row.marketPubkey, splines: row.splinePubkey, rules: null }]),
);
const read = (state: unknown) => toAccount(traderState.parse(state), markets, NOW);

/** A made-up isolated SOL short next to the real cross account, with margins as plain strings like the docs describe. */
function withIsolated(change: { liquidationPrice?: string; riskTier?: string } = {}) {
  const copy = structuredClone(trader);
  const [cross] = copy.snapshot.subaccounts;
  const isolated = {
    subaccountIndex: 1,
    collateral: "100000000",
    margin: {
      unrealizedPnl: "-20", portfolioValue: "80", maintenanceMargin: "13.4", riskTier: change.riskTier ?? "safe",
      positions: { SOL: { positionValue: "-670", liquidationPrice: change.liquidationPrice ?? "70.35" } },
    },
    positions: [{ symbol: "SOL", basePositionLots: "-1000", entryPriceUsd: "65", virtualQuotePositionLots: "650000000", accumulatedFundingQuoteLots: "-1500000", stopLossTriggers: [] }],
    triggers: [{ symbol: "SOL", takeProfitTriggers: [], stopLossTriggers: [{ status: "active" }] }],
  };
  return { ...copy, snapshot: { ...copy.snapshot, subaccounts: [cross, isolated] } };
}

describe("facts from a real response", () => {
  const account = read(trader)!;
  const held = (symbol: string) => account.facts.positions.find((position) => position.symbol === symbol)!;

  it("reads the account totals", () => {
    expect(account.facts).toMatchObject({ source: "live", asOf: NOW, collateralUsd: 515976.350661, equityUsd: 360975.571224, pnlUsd: -155000.779437, maintenanceUsd: 115978.459714 });
    expect(account.facts.positions).toHaveLength(5);
  });

  it("reads a short with a liquidation price", () => {
    const apple = held("AAPL");
    expect(apple).toMatchObject({ spoken: "Apple", side: "short", size: 200, entryPrice: 337.44, notionalUsd: 69220, liquidationPrice: 1541.21, fundingUsd: 498.8, hasStopLoss: false });
    expect(apple.markPrice).toBeCloseTo(346.1, 6);
    expect(apple.pnlUsd).toBeCloseTo(-1731.94519, 5);
    expect(apple.pnlPct).toBeCloseTo(-2.5664, 3);
    expect(apple.distancePct).toBeCloseTo(345.3077, 3);
  });

  it("reads a long without one", () => {
    expect(held("SOL")).toMatchObject({ spoken: "SOL", assetId: 0, side: "long", size: 2.04, liquidationPrice: null, distancePct: null });
    expect(held("SOL").markPrice).toBeCloseTo(61.48, 6);
    expect(held("ETH")).toMatchObject({ spoken: "ether", fundingUsd: -469.422 });
  });

  it("puts the nearest to liquidation first, then the largest, with holdings in the same order", () => {
    expect(account.facts.positions.map((position) => position.symbol)).toEqual(["AAPL", "ETH", "kBONK", "BTC", "SOL"]);
    expect(account.holdings.map((holding) => holding.market)).toEqual(["AAPL", "ETH", "kBONK", "BTC", "SOL"]);
    expect(account).toMatchObject({ subaccounts: [0], pdaIndex: 0 });
  });

  it("says so when the wallet has no Phoenix account", () => expect(read(noAccount)).toBeNull());
});

describe("isolated subaccounts", () => {
  it("are added to the totals and sorted in by distance", () => {
    const { facts, holdings, subaccounts } = read(withIsolated())!;
    expect(facts.collateralUsd).toBeCloseTo(515976.350661 + 100, 6);
    expect(facts.equityUsd).toBeCloseTo(360975.571224 + 80, 6);
    expect(facts.positions[0]).toMatchObject({ side: "short", size: 10, markPrice: 67, pnlUsd: -20, fundingUsd: -1.5, hasStopLoss: true });
    expect(facts.positions[0].distancePct).toBeCloseTo(5, 6);
    expect(holdings[0]).toEqual({ market: "SOL", subaccount: 1, lots: -1000 });
    expect(subaccounts).toEqual([0, 1]);
  });

  it("get their own name when the same market is also held in cross margin", () => {
    const { facts } = read(withIsolated())!;
    const named = facts.positions.filter((position) => position.spoken.includes("SOL")).map(({ symbol, spoken }) => [symbol, spoken]);
    expect(named).toEqual([["SOL (isolated 1)", "isolated SOL"], ["SOL", "SOL"]]);
    const alone = withIsolated();
    alone.snapshot.subaccounts[0].positions = [];
    expect(read(alone)!.facts.positions[0]).toMatchObject({ symbol: "SOL (isolated 1)", spoken: "SOL" });
  });

  it("count as zero distance once they're past liquidation", () => {
    expect(read(withIsolated({ liquidationPrice: "66" }))!.facts.positions[0].distancePct).toBe(0);
    for (const riskTier of ["liquidatable", "backstopLiquidatable", "highRisk"]) {
      expect(read(withIsolated({ riskTier, liquidationPrice: "-1" }))!.facts.positions[0]).toMatchObject({ spoken: "isolated SOL", distancePct: 0 });
    }
  });

  it("aren't guessed at when Phoenix can't compute the margin", () => {
    const broken = withIsolated();
    const [cross, isolated] = broken.snapshot.subaccounts;
    const subaccounts = [cross, { ...isolated, margin: null, marginError: "margin_unavailable" }];
    expect(() => read({ ...broken, snapshot: { ...broken.snapshot, subaccounts } })).toThrow("without its market or margin");
  });
});

describe("spoken names", () => {
  it.each([
    ["SOL", "Solana", "crypto", "SOL"], ["BTC", "Bitcoin", "crypto", "bitcoin"], ["kBONK", "Bonk", "crypto", "K BONK"], ["TSLA", "Tesla", "equities", "Tesla"],
    ["MRVL", "Marvell Technology, Inc.", "equities", "Marvell"], ["PANW", "Palo Alto Networks Inc", "equities", "Palo Alto Networks"], ["LLY", "Eli Lilly and Company", "equities", "Eli Lilly"],
    ["SOXL", "3X Daily Semiconductor", "equities", "SOXL"], ["TLT", "20+ Year Treasury Bond ETF", "equities", "TLT"], ["IBM", "International Business Machines", "equities", "International Business Machines"],
    ["GOLD", "Gold", "commodities", "gold"], ["USDJPY", "Yen", null, "dollar yen"], ["NEW", null, null, "NEW"],
  ])("%s", (symbol, name, assetClass, spoken) => expect(spokenName(symbol, name, assetClass)).toBe(spoken));
});

describe("the reader", () => {
  const wallet = trader.authority;
  const respond = (routes: Record<string, unknown>) =>
    vi.fn<typeof fetch>(async (input) => {
      const body = routes[new URL(String(input)).pathname];
      return body === undefined ? new Response("secret internal details", { status: 500 }) : Response.json(body);
    });
  const routes = { [`/v1/trader/state/${wallet}`]: trader, "/v1/view/exchange/markets": marketRows, "/v1/view/exchange/keys": keys };

  it("loads markets once and the account every time", async () => {
    const send = respond(routes);
    const phoenix = phoenixReader("https://phoenix.test", () => NOW, send);
    expect((await phoenix.readAccount(wallet))?.facts.positions).toHaveLength(5);
    await phoenix.readAccount(wallet);
    expect(send).toHaveBeenCalledTimes(4);
    expect(await phoenix.marketAccounts("SOL")).toMatchObject({ assetId: 0, perpAssetMap: keys.perpAssetMap, globalTraderIndex: keys.globalTraderIndex });
    await expect(phoenix.marketAccounts("NOPE")).rejects.toThrow("unknown market");
  });

  it("gives live prices with each market's rules, and leaves out what can't be traded in cross margin", async () => {
    const rules = { marketStatus: "active", isolatedOnly: false, takerFee: 0.00035, leverageTiers: [{ maxLeverage: 25 }], riskFactors: { maintenanceBps: 5000 } };
    const rows = marketRows.map((row) => ({ ...row, ...(row.symbol === "SOL" && rules), ...(row.symbol === "BTC" && { ...rules, isolatedOnly: true }), ...(row.symbol === "TSLA" && { ...rules, marketStatus: "paused" }) }));
    const prices = { markets: ["SOL", "BTC", "TSLA", "NEW"].map((symbol) => ({ symbol, mark_price: 61.7 })) };
    const send = respond({ ...routes, "/v1/view/exchange/markets": rows, "/v1/markets/stats/latest": prices });
    const phoenix = phoenixReader("https://phoenix.test", () => NOW, send);
    expect(await phoenix.quotes()).toEqual([{ symbol: "SOL", spoken: "SOL", assetId: 0, price: 61.7, decimals: 2, maxLeverage: 25, maintenance: 0.02, fee: 0.00035 }]);
    const asked = send.mock.calls.length;
    await phoenix.quotes();
    expect(send).toHaveBeenCalledTimes(asked);
  });

  it("fails without passing on what Phoenix said, and recovers", async () => {
    const send = respond({});
    const phoenix = phoenixReader("https://phoenix.test", () => NOW, send);
    await expect(phoenix.readAccount(wallet)).rejects.toThrow("Phoenix answered 500");
    send.mockImplementation(respond(routes));
    expect(await phoenix.readAccount(wallet)).not.toBeNull();
  });

  it("refuses shapes it doesn't know, and anything that isn't an address", async () => {
    const phoenix = phoenixReader("https://phoenix.test", () => NOW, respond({ ...routes, [`/v1/trader/state/${wallet}`]: { hello: 1 } }));
    await expect(phoenix.readAccount(wallet)).rejects.toThrow("unknown shape");
    await expect(phoenix.readAccount("../../v1/admin")).rejects.toThrow("not a wallet address");
  });
});
