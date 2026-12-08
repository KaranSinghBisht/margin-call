import { describe, expect, it } from "vitest";
import { HttpError } from "../http/http";
import { getLine } from "../line/lines";
import { person, PHONE, SITE, SOL, testServices, WALLET } from "../testServices";
import { sessionCookie } from "../user/session";
import { enterAsGuest, enterWithGoogle } from "../user/sign-in";
import { watchPass } from "../watch/pass";
import { backstop, forgetMe, movePrices as pretendPrice, newAlert, trade } from "./change";
import { showDesk, showSession, type DeskView } from "./desk";

const HOST = new URL(SITE).host;
const refusal = (attempt: Promise<Response>) => attempt.then(() => "accepted", (error: unknown) => (error instanceof HttpError ? error.code : error));
const cookieIn = (response: Response) => response.headers.get("set-cookie")!.split(";")[0];

/** Someone at the dashboard. */
function visitor(test: ReturnType<typeof testServices>, cookie: string) {
  const { services } = test;
  const post = (body: object = {}, headers: Record<string, string> = {}) =>
    new Request(`${SITE}/api/desk`, { method: "POST", body: JSON.stringify(body), headers: { host: HOST, origin: SITE, cookie, "content-type": "application/json", ...headers } });
  const open = async () => (await (await showDesk(new Request(`${SITE}/api/desk`, { headers: { cookie } }), services)).json()) as DeskView;
  const order = (side: "long" | "short", size: number, symbol = "SOL") => post({ by: "site", action: { kind: "add", symbol, side, size, price: 60 } });
  const buy = async (size: number) => (await trade(order("long", size), services)).json();
  return { post, open, order, buy };
}

const signedIn = (change = {}, user = "g:someone") => {
  const test = testServices(change);
  return { ...test, me: visitor(test, sessionCookie(test.services, user)["set-cookie"].split(";")[0]) };
};

describe("accounts", () => {
  it("lets anyone in as a guest, with play money", async () => {
    const test = testServices();
    const cookie = cookieIn(await enterAsGuest(visitor(test, "").post(), test.services));
    const desk = await visitor(test, cookie).open();
    expect(desk).toMatchObject({ kind: "guest", wallet: null, facts: { source: "play", equityUsd: 1_000, positions: [] }, alerts: [], line: null });
    expect(await refusal(showDesk(new Request(SITE), test.services))).toBe("signed-out");
  });

  it("keeps a guest's account when they sign in, but never replaces one", async () => {
    const test = testServices();
    const guest = cookieIn(await enterAsGuest(visitor(test, "").post(), test.services));
    await visitor(test, guest).buy(10);
    const google = cookieIn(await enterWithGoogle(visitor(test, guest).post({ credential: "good:42" }), test.services));
    expect((await visitor(test, google).open()).facts.positions[0].size).toBe(10);

    const another = cookieIn(await enterAsGuest(visitor(test, "").post(), test.services));
    await visitor(test, another).buy(3);
    const again = cookieIn(await enterWithGoogle(visitor(test, another).post({ credential: "good:42" }), test.services));
    expect((await visitor(test, again).open()).facts.positions[0].size).toBe(10);
    expect(await refusal(enterWithGoogle(visitor(test, "").post({ credential: "forged" }), test.services))).toBe("bad-signature");
  });

  it("stores neither Google's id nor the phone number in the clear, and says neither", async () => {
    const { services, me, connect } = signedIn();
    await connect({ account: "play" }, "g:someone");
    expect(JSON.stringify(await me.open())).not.toContain(PHONE.slice(3, 9));
    expect(JSON.stringify(await getLine(services.store, "g:someone"))).not.toContain(PHONE.slice(3, 9));
    const shown = await (await showSession(new Request(SITE), services)).json();
    expect(shown).toEqual({ ready: true, phones: true, google: "our-client", kind: null, wallet: null });
  });

  it("forgets everything when asked", async () => {
    const { services, me, connect } = signedIn();
    await connect({ account: "play" }, "g:someone");
    await me.buy(10);
    await newAlert(me.post({ kind: "price", symbol: "SOL", above: true, at: 70 }), services);
    expect((await forgetMe(me.post(), services)).headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await me.open()).toMatchObject({ facts: { equityUsd: 1_000, positions: [] }, trades: [], alerts: [], line: null });
  });

  it("only takes changes from our own pages", async () => {
    const { services, me } = signedIn();
    expect(await refusal(trade(me.post({}, { origin: "https://evil.example" }), services))).toBe("wrong-site");
    for (const size of [-1, 0, "10", 1e13]) expect(await refusal(trade(me.post({ by: "site", action: { kind: "add", symbol: "SOL", side: "long", size, price: 60 } }), services))).toBe("bad-request");
    expect(await refusal(trade(me.post({ by: "guard", action: { kind: "hold", minutes: 5 } }), services))).toBe("bad-request");
    // Play money holds no longer than the real guard can.
    expect(await refusal(trade(me.post({ by: "site", action: { kind: "hold", minutes: 31 } }), services))).toBe("bad-request");
    expect(await refusal(trade(me.post({ by: "site", action: { kind: "hold", minutes: 30 } }), services))).toBe("accepted");
  });
});

describe("trading play money on the site", () => {
  it("buys, refuses what the account can't carry, and loses nothing when two orders arrive at once", async () => {
    const { services, me } = signedIn();
    const both = await Promise.all([trade(me.order("long", 10), services), trade(me.order("long", 5), services)]);
    expect(both.map(({ status }) => status)).toEqual([200, 200]);
    expect((await me.open()).facts.positions[0].size).toBe(15);
    expect(await (await trade(me.order("long", 5_000), services)).json()).toMatchObject({ problem: "failed", desk: { facts: { positions: [{ size: 15 }] } } });
  });

  it("only lets the page's guard cut when a cut is due", async () => {
    const { services, me } = signedIn();
    await me.buy(100);
    expect(await (await backstop(me.post(), services)).json()).toMatchObject({ problem: "failed" });
    await pretendPrice(me.post({ pct: -13.5 }), services);
    expect((await (await backstop(me.post(), services)).json()).desk).toMatchObject({ trades: [{ by: "guard", change: -50 }, { by: "site" }] });
  });

  it("is liquidated like on Phoenix if nobody does anything", async () => {
    const { services, me } = signedIn();
    await me.buy(100);
    const { desk } = await (await pretendPrice(me.post({ pct: -20 }), services)).json();
    expect(desk).toMatchObject({ facts: { positions: [] }, trades: [{ by: "liquidation" }, {}] });
  });
});

describe("play money on a real phone", () => {
  const onThePhone = async (change = {}) => {
    const test = signedIn(change);
    await test.connect({ account: "play" }, "g:someone");
    return test;
  };

  it("warns about a crash, and cuts when told to", async () => {
    const { services, me, dialled } = await onThePhone();
    await me.buy(100);
    await watchPass(services);
    expect(dialled).toHaveLength(0);
    await pretendPrice(me.post({ pct: -11 }), services);
    await watchPass(services);
    const talking = person(services, dialled[0]);
    expect(await talking.pickUp()).toMatch(/Your Sol long is 4\.\d percent from liquidation\. Press 1/);
    expect(await talking.press("1")).toMatch(/Done\. /);
    const { facts, trades } = await me.open();
    expect([facts.positions[0].size, trades[0].by]).toEqual([50, "call"]);
  });

  it("buys more when asked, but only after a yes", async () => {
    const { services, me, dialled, connect } = await onThePhone();
    await me.buy(10);
    const { ringBack } = await import("../call/place");
    await ringBack(services, "g:someone", await connect({ account: "play" }, "g:someone"));
    const talking = person(services, dialled[0]);
    await talking.pickUp();
    expect(await talking.say("okay do one thing, buy 10 more of this position")).toContain("That buys 10 Sol at about 60 dollars, worth $600.");
    expect((await me.open()).facts.positions[0].size).toBe(10);
    expect(await talking.say("confirm")).toContain("Done. You're long 20 Sol");
    expect((await me.open()).facts.positions[0].size).toBe(20);
  });

  it("calls when an alert comes true, once", async () => {
    const { services, me, dialled, world, advance, connect } = await onThePhone();
    await me.buy(10);
    const { ringBack } = await import("../call/place");
    await ringBack(services, "g:someone", await connect({ account: "play" }, "g:someone"));
    const asking = person(services, dialled[0]);
    await asking.pickUp();
    expect(await asking.say("call me when SOL hits 70")).toContain("I'll call you when Sol gets up to 70 dollars.");
    await asking.hangUp();
    expect((await me.open()).alerts).toMatchObject([{ rule: { kind: "price", at: 70, above: true } }]);
    advance(15_000);
    await watchPass(services);
    expect(dialled).toHaveLength(1);

    world.quotes = [{ ...SOL, price: 70.5 }];
    advance(15_000);
    await watchPass(services);
    expect(dialled).toHaveLength(2);
    const told = person(services, dialled[1]);
    expect(await told.pickUp()).toContain("Sol got up to 70 dollars. You asked me to call when that happened. Your Sol long is up $105.");
    await told.say("close it");
    expect(await told.say("yes")).toContain("closed");
    await told.hangUp();
    for (let pass = 0; pass < 20; pass++) {
      advance(60_000);
      await watchPass(services);
    }
    expect(dialled).toHaveLength(2);
    expect(await me.open()).toMatchObject({ alerts: [], facts: { positions: [] } });
  });

  it("stops ringing about play money when the free minutes are gone, but never about real money", async () => {
    const { services, me, dialled, connect } = await onThePhone();
    const { ring } = await import("../call/place");
    await ring(services, "g:someone", await connect({ account: "play" }, "g:someone"), { callId: "one", symbol: null, practice: null });
    const talking = person(services, dialled[0]);
    await talking.hangUp("completed", 1_150);
    await talking.hangUp("completed", 1_150);
    expect((await me.open()).line?.credit).toEqual({ left: 50, of: 1_200 });
    await ring(services, "g:someone", await connect({ account: "play" }, "g:someone"), { callId: "two", symbol: null, practice: null });
    await person(services, dialled[1]).hangUp("completed", 90);
    await me.buy(100);
    await pretendPrice(me.post({ pct: -11 }), services);
    expect(await watchPass(services)).toMatchObject({ failed: 1, rang: 0 });
    await connect({}, WALLET); // The same phone, now for a real account in danger.
    expect(await watchPass(services)).toMatchObject({ rang: 1 });
  });
});
