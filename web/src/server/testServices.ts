/** A whole server in memory for the tests. Storage, tokens and rules are real; Phoenix, Solana and Twilio are stand-ins. */

import { address } from "@solana/kit";
import { vi } from "vitest";
import { signedSize, type AccountFacts, type PositionFacts, type Quote } from "@/core";
import type { Guard, MarketAccounts } from "@/core/guard";
import { account, solLong } from "@/core/testFacts";
import type { PriceMarket } from "@/core/bets/cover";
import type { Jupiter } from "./bets/jupiter";
import type { Config } from "./config";
import type { World as WorldMarkets } from "./bets/world/reader";
import type { JupMarket, JupPosition } from "./bets/schema";
import { pickedUp } from "./call/open";
import { settled } from "./call/result";
import { callStatus } from "./call/status";
import { answered } from "./call/turn";
import { phoneVault } from "./crypto/phones";
import { deriveKey, sealer } from "./crypto/seal";
import type { GuardClient, GuardStatus, SendResult } from "./guard/chain";
import type { ChainOutcome } from "./guard/outcome";
import { connectLine, DEFAULT_SETTINGS, type LineSettings } from "./line/lines";
import { takeCode } from "./line/setup";
import { afterLive } from "./live/handover";
import type { Thought } from "./model/claude";
import type { Account } from "./phoenix/facts";
import type { OutgoingCall } from "./phone/twilio";
import { twilioSignature } from "./phone/signature";
import type { Services } from "./services";
import { memoryStore } from "./storage/memory";

export const WALLET = "Cu7JZ8C7pZfPGtoXKT9NbXbSoPmvPkyDsqPMCSkBDFh5";
export const PHONE = "+919876543210";
export const SITE = "https://margincall.example";
export const START = Date.UTC(2026, 11, 7, 3);
const TOKEN = "twilio-auth-token";
const KEY = address("RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4");

export const GUARD: Guard = {
  owner: address(WALLET), traderAccount: KEY, operator: KEY, bump: 255, callLineBps: 500, actLineBps: 200, backstopCutBps: 5000, maxSlippageBps: 100,
  anytime: false, actions: 4n, lastActionSlot: 100n, holdUntilSlot: 0n,
};

export const SOL: Quote = { symbol: "SOL", spoken: "SOL", assetId: 0, price: 60, maxLeverage: 25, maintenance: 0.02, fee: 0.00035, decimals: 2 };
export const BTC: Quote = { symbol: "BTC", spoken: "bitcoin", assetId: 1, price: 90_000, maxLeverage: 40, maintenance: 0.0125, fee: 0.00035, decimals: 4 };

/** What the outside world looks like. Tests change it as they go. */
export interface World {
  positions: PositionFacts[] | null;
  quotes: Quote[];
  guard: Guard | null;
  slot: bigint;
  /** What the guard says to the next transaction. */
  send: () => SendResult;
  /** What the network says about a sent transaction. */
  outcome: ChainOutcome | null;
  phoenixDown: boolean;
  /** Reading guards fails, for example because the RPC limits us. */
  rpcDown: boolean;
  /** Runs when a transaction has been sent, for example to shrink the position. */
  onSent: () => void;
  /** Jupiter's price markets, the markets by id, and the wallet's real bets. */
  priceMarkets: PriceMarket[];
  markets: Record<string, JupMarket>;
  bets: JupPosition[];
}

function fakeJupiter(world: World) {
  return {
    positions: vi.fn<Jupiter["positions"]>(async () => world.bets),
    market: vi.fn<Jupiter["market"]>(async (id) => {
      const found = world.markets[id];
      if (!found) throw new Error("no such market");
      return found;
    }),
    priceMarkets: vi.fn<Jupiter["priceMarkets"]>(async (asset) => world.priceMarkets.filter((market) => market.event.includes(asset))),
    known: vi.fn<Jupiter["known"]>(() => null),
  };
}

const market = { assetId: 0, orderbook: KEY, splines: KEY, perpAssetMap: KEY, globalTraderIndex: [KEY], activeTraderBuffer: [KEY] } satisfies MarketAccounts;

function accountOf(positions: PositionFacts[], wallet: string, now: number): Account {
  const facts: AccountFacts = account(positions, { wallet, asOf: now });
  const holdings = positions.map((position) => ({
    market: position.symbol.split(" ")[0],
    subaccount: position.symbol.includes("isolated") ? 1 : 0,
    lots: Math.round(signedSize(position) * 100),
  }));
  return { facts, holdings, subaccounts: [0], pdaIndex: 0 };
}

function fakeGuard(world: World) {
  const sending = async (): Promise<SendResult> => {
    const result = world.send();
    if (result.sent) world.onSent();
    return result;
  };
  return {
    program: KEY,
    operator: KEY,
    read: vi.fn<GuardClient["read"]>(async (_, subaccounts) => {
      if (world.rpcDown) throw new Error("The RPC is down");
      const guards = subaccounts.map((subaccount): GuardStatus => ({ subaccount, traderAccount: KEY, address: KEY, guard: world.guard, delegate: world.guard ? "guard" : "nobody", armed: world.guard !== null }));
      return { slot: world.slot, guards };
    }),
    cut: vi.fn<GuardClient["cut"]>(sending),
    hold: vi.fn<GuardClient["hold"]>(sending),
    backstop: vi.fn<GuardClient["backstop"]>(sending),
    outcome: vi.fn<GuardClient["outcome"]>(async () => world.outcome),
    recentBlockhash: vi.fn<GuardClient["recentBlockhash"]>(),
    slotMs: vi.fn<GuardClient["slotMs"]>(async () => 213),
  };
}

export function testServices(change: Partial<World> = {}) {
  let time = START;
  const world: World = { positions: [solLong], quotes: [SOL, BTC], guard: GUARD, slot: 1000n, send: () => ({ sent: true, signature: "signature" }), outcome: { kind: "done" }, phoenixDown: false, rpcDown: false, onSent: () => undefined, priceMarkets: [], markets: {}, bets: [], ...change };
  const now = () => time;
  const advance = (ms: number) => void (time += ms);
  const store = memoryStore(now);
  const dialled: OutgoingCall[] = [];
  const work: (() => Promise<void>)[] = [];
  const guard = fakeGuard(world);
  const jupiter = fakeJupiter(world);
  const placeCall = vi.fn(async (call: OutgoingCall) => void dialled.push(call));
  const model = { answer: vi.fn(async (): Promise<Thought | null> => null) };
  const services = {
    now,
    sleep: async (ms: number) => advance(ms),
    later: (run: () => Promise<void>) => void work.push(run),
    store,
    phoenix: {
      readAccount: vi.fn(async (wallet: string) => {
        if (world.phoenixDown) throw new Error("Phoenix is down");
        return world.positions && accountOf(world.positions, wallet, time);
      }),
      quotes: vi.fn(async () => {
        if (world.phoenixDown) throw new Error("Phoenix is down");
        return world.quotes;
      }),
      marketAccounts: vi.fn(async () => market),
    },
    jupiter,
    world: null as WorldMarkets | null,
    guard,
    model,
    desk: { baseUrl: SITE, twilio: { placeCall, number: "+15550001111", authToken: TOKEN }, tokens: sealer("a token secret that is long enough"), vault: phoneVault("a phone secret that is long enough"), voice: null, liveVoice: null as string | null },
    tokens: sealer("a session secret that is long enough"),
    userKey: deriveKey("a session secret that is long enough", "google ids"),
    google: { clientId: "our-client", subjectOf: vi.fn(async (token: string) => (token.startsWith("good:") ? token.slice(5) : null)) },
    config: { baseUrl: SITE, serverless: true, development: false, watchSecret: "a watch secret that is long enough", callMinutesADay: 30, world: null as Config["world"] },
  } satisfies Services;

  /** Runs whatever was left for after the response. */
  const finishWork = async () => {
    for (let run = work.shift(); run; run = work.shift()) await run();
  };
  const connect = async (settings: Partial<LineSettings> = {}, wallet = WALLET, phone = PHONE) => {
    const { vault } = services.desk;
    const line = { phone: vault.encrypt(phone, wallet), phoneIndex: vault.index(phone), masked: "+91 •••• 3210", since: time, settings: { ...DEFAULT_SETTINGS, account: "phoenix" as const, ...settings } };
    await connectLine(store, wallet, line);
    return line;
  };
  return { services, world, dialled, guard, model, placeCall, advance, finishWork, connect, jupiter };
}

const HANDLERS = { voice: pickedUp, turn: answered, result: settled, status: callStatus, code: takeCode, after: afterLive };

/** A webhook as Twilio would send it. */
export function webhook(url: string, fields: Record<string, string> = {}, token = TOKEN): Request {
  const body = new URLSearchParams({ CallSid: "CA1", ...fields });
  return new Request(url, { method: "POST", body, headers: { "x-twilio-signature": twilioSignature(token, url, body) } });
}

const unescape = (xml: string) => xml.replace(/&(lt|gt|quot|apos|amp);/g, (_, name: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[name]!);

export interface Heard {
  say: string;
  /** Where Twilio goes next, after an answer or by itself. */
  next: string | null;
  /** Twilio goes on without waiting for an answer. */
  redirects: boolean;
  twiml: string;
}

/** Sends a webhook to its handler and reads the TwiML the way Twilio would. */
export async function send(services: Services, url: string, fields: Record<string, string> = {}): Promise<Heard> {
  const path = new URL(url).pathname.replace("/api/phone/", "") as keyof typeof HANDLERS;
  const response = await HANDLERS[path](webhook(url, fields), services);
  const twiml = await response.text();
  if (response.status !== 200) throw new Error(`${response.status} ${twiml}`);
  const spoken = [...twiml.matchAll(/<Say[^>]*>([^<]*)<\/Say>/g)].map((match) => unescape(match[1])).join(" ");
  const redirect = /<Redirect[^>]*>([^<]*)<\/Redirect>/.exec(twiml)?.[1];
  const action = /<Gather[^>]* action="([^"]*)"/.exec(twiml)?.[1];
  return { say: spoken, next: redirect || action ? unescape(redirect ?? action ?? "") : null, redirects: redirect !== undefined, twiml };
}

/** A person on the phone. Each method returns everything they hear until it's their turn again. */
export function person(services: Services, call: OutgoingCall) {
  let next: string | null = call.url;
  let hops = 0;
  const go = async (fields: Record<string, string>): Promise<string> => {
    const heard: string[] = [];
    for (let reply: Heard | null = null; next && (!reply || reply.redirects); ) {
      reply = await send(services, next, reply ? {} : fields);
      heard.push(reply.say);
      next = reply.next;
      hops++;
    }
    return heard.join(" ");
  };
  return {
    pickUp: () => go({}),
    press: (Digits: string) => go({ Digits }),
    say: (SpeechResult: string) => go({ SpeechResult, Confidence: "0.9" }),
    silence: () => go({}),
    hangUp: (CallStatus = "completed", seconds = 0) => send(services, call.statusCallback, { CallStatus, CallDuration: String(seconds) }),
    /** The address that gets the next answer, or null once the line has hung up. */
    get next() {
      return next;
    },
    get hops() {
      return hops;
    },
  };
}
