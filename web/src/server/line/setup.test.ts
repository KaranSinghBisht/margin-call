import { generateKeyPairSync, sign } from "node:crypto";
import { getAddressDecoder } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { connectMessage } from "@/core";
import { HttpError } from "../http/http";
import { person, PHONE, SITE, testServices, WALLET, webhook } from "../testServices";
import { allUsers, changeSettings, getLine, removeLine } from "./lines";
import { showDesk } from "../app/desk";
import { sessionCookie } from "../user/session";
import { ringMe, saveSettings } from "./manage";
import { finishSetup, startSetup, takeCode } from "./setup";

const HOST = new URL(SITE).host;

function newWallet() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const wallet = getAddressDecoder().decode(Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url"));
  return { wallet, signText: (text: string) => sign(null, Buffer.from(text), privateKey).toString("base64") };
}

const post = (body: object, headers: Record<string, string> = {}) =>
  new Request(`${SITE}/api/line`, { method: "POST", body: JSON.stringify(body), headers: { host: HOST, origin: SITE, "content-type": "application/json", ...headers } });

function proof(now: number, host = HOST, { wallet, signText } = newWallet(), phone = PHONE) {
  const signedAt = new Date(now).toISOString();
  return { wallet, phone, signedAt, signature: signText(connectMessage({ host, wallet, phone, signedAt })) };
}

const refusal = (attempt: Promise<Response>) => attempt.then(() => "accepted", (error: unknown) => (error instanceof HttpError ? error.code : error));

/** Someone has asked for the call, and answered it. */
async function answerSetup() {
  const test = testServices();
  const { services, dialled } = test;
  const { setup, code } = await (await startSetup(post(proof(services.now())), services)).json();
  const answering = person(services, dialled[0]);
  const heard = await answering.pickUp();
  const finish = () => finishSetup(post({ setup }), services);
  return { ...test, answering, heard, code: code as string, wrong: code === "000000" ? "111111" : "000000", finish };
}

describe("connecting a phone", () => {
  it("tells the page when the call is over and nobody typed the code", async () => {
    const { services, dialled } = testServices();
    const { setup, from } = await (await startSetup(post(proof(services.now())), services)).json();
    expect(from).toMatch(/^\+1/);
    const ask = async () => (await finishSetup(post({ setup }), services)).json();
    expect(await ask()).toEqual({ line: null });
    await person(services, dialled[0]).hangUp("no-answer");
    expect(await ask()).toEqual({ line: null, over: true });
  });

  it("takes a signature, and the code on the screen typed on the phone", async () => {
    const { dialled, services, answering, heard, code, finish } = await answerSetup();
    expect(dialled).toHaveLength(1);
    expect(dialled[0].to).toBe(PHONE);
    expect(code).toMatch(/^\d{6}$/);
    expect(heard).not.toMatch(/\d/); // Some countries don't allow calls that read out codes.
    expect(await (await finish()).json()).toEqual({ line: null });
    expect(await answering.press(code)).toMatch(/connected now/);

    const done = await finish();
    const cookie = done.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly; SameSite=Strict; Secure$/);
    const seen = await (await showDesk(new Request(SITE, { headers: { cookie: cookie.split(";")[0] } }), services)).text();
    expect(JSON.parse(seen)).toMatchObject({ kind: "wallet", line: { phone: "+91 •••• 3210", settings: { account: "play", callLinePct: 5, paused: false }, credit: { left: 1200, of: 1200 } } });
    expect(seen).not.toContain(PHONE.slice(3, 9));
    expect(await refusal(finish())).toBe("expired");
  });

  it("allows two slips, but not a third", async () => {
    const slipped = await answerSetup();
    for (const typed of [slipped.wrong, "12"]) expect(await slipped.answering.press(typed)).toMatch(/not it\. Type/);
    expect(await slipped.answering.press(slipped.code)).toMatch(/connected now/);

    const guessed = await answerSetup();
    const { url } = guessed.dialled[0];
    for (let guess = 0; guess < 3; guess++) await guessed.answering.press(guessed.wrong);
    expect(guessed.answering.next).toBeNull();
    expect(await (await takeCode(webhook(url, { Digits: guessed.code }), guessed.services)).text()).toMatch(/expired/);
    expect(await refusal(guessed.finish())).toBe("expired");
    expect(await allUsers(guessed.services.store)).toEqual([]);
  });

  it("gives the same answer when Twilio asks twice", async () => {
    const { services, dialled, code } = await answerSetup();
    const type = async () => (await takeCode(webhook(dialled[0].url, { Digits: code }), services)).text();
    const first = await type();
    expect(first).toMatch(/connected now/);
    expect(await type()).toBe(first);
  });

  it("connects nothing if nobody types", async () => {
    const { services, advance, finish } = await answerSetup();
    advance(11 * 60_000);
    expect(await refusal(finish())).toBe("expired");
    expect(await allUsers(services.store)).toEqual([]);
  });

  it("refuses signatures that are old, reused, for another site or for another number", async () => {
    const { services, advance, placeCall } = testServices();
    const now = services.now();
    expect(await refusal(startSetup(post(proof(now, "evil.example")), services))).toBe("bad-signature");
    expect(await refusal(startSetup(post({ ...proof(now), phone: "+14155550100" }), services))).toBe("bad-signature");
    expect(await refusal(startSetup(post(proof(now), { origin: "https://evil.example" }), services))).toBe("wrong-site");
    expect(await refusal(startSetup(post({ ...proof(now), phone: "98765" }), services))).toBe("bad-phone");
    expect(placeCall).not.toHaveBeenCalled();
    const once = proof(now);
    expect(await refusal(startSetup(post(once), services))).toBe("accepted");
    expect(await refusal(startSetup(post(once), services))).toBe("expired");
    advance(6 * 60_000);
    expect(await refusal(startSetup(post(proof(now)), services))).toBe("expired");
  });

  it("rings one number at most three times an hour and five times a day, whoever asks, and asking too often doesn't make the wait longer", async () => {
    const { services, placeCall, advance } = testServices();
    services.config.callMinutesADay = 1_000;
    const ask = () => refusal(startSetup(post(proof(services.now())), services));
    const asks = [];
    for (let time = 0; time < 12; time++) asks.push(await ask());
    expect(asks).toEqual([...Array(3).fill("accepted"), ...Array(9).fill("too-many-calls")]);
    expect(placeCall).toHaveBeenCalledTimes(3);
    advance(61 * 60_000);
    const later = [];
    for (let time = 0; time < 4; time++) later.push(await ask());
    expect(later).toEqual(["accepted", "accepted", "too-many-calls", "too-many-calls"]);
    advance(22 * 60 * 60_000);
    expect(await ask()).toBe("too-many-calls");
    advance(2 * 60 * 60_000);
    expect(await ask()).toBe("accepted");
  });

  it("lets one wallet ask six times a day, whatever numbers it tries", async () => {
    const { services, advance } = testServices();
    services.config.callMinutesADay = 1_000;
    const one = newWallet();
    const ask = (last: number) => refusal(startSetup(post(proof(services.now(), HOST, one, `+1202555010${last}`)), services));
    const asks = [];
    for (let last = 0; last < 8; last++) asks.push(await ask(last));
    expect(asks).toEqual([...Array(6).fill("accepted"), "too-many-calls", "too-many-calls"]);
    advance(23 * 60 * 60_000);
    expect(await ask(8)).toBe("too-many-calls");
    advance(61 * 60_000);
    expect(await ask(9)).toBe("accepted");
  });

  it("only takes the code from Twilio", async () => {
    const { services, dialled } = testServices();
    const { code } = await (await startSetup(post(proof(services.now())), services)).json();
    expect((await takeCode(webhook(dialled[0].url, { Digits: code }, "a guessed token"), services)).status).toBe(403);
  });

  it("limits calls by phone, so moving it to another wallet doesn't reset them", async () => {
    const { services, dialled, connect, advance } = testServices();
    const answers = [];
    for (let ask = 0; ask < 20; ask++) {
      const { wallet } = newWallet();
      await connect({}, wallet);
      const cookie = sessionCookie(services, wallet)["set-cookie"].split(";")[0];
      answers.push(await refusal(ringMe(post({ practice: true }, { cookie }), services)));
      advance(60_000);
    }
    expect(dialled).toHaveLength(15);
    expect(answers.slice(15)).toEqual(Array(5).fill("too-many"));
  });

  it("can't bring a removed phone back by saving its settings", async () => {
    const { services, connect } = testServices();
    const line = await connect();
    await removeLine(services.store, WALLET, line.since);
    expect(await changeSettings(services.store, WALLET, line.since, { paused: true })).toBeNull();
    expect(await getLine(services.store, WALLET)).toBeNull();
  });

  it("takes a Google sign-in instead, if it was just now", async () => {
    const { services, advance, dialled } = testServices();
    const cookieOf = (user: string) => sessionCookie(services, user)["set-cookie"].split(";")[0];
    const cookie = cookieOf("g:someone");
    expect(await refusal(startSetup(post({ phone: PHONE }), services))).toBe("signed-out");
    for (const user of ["guest:someone", WALLET]) expect(await refusal(startSetup(post({ phone: PHONE }, { cookie: cookieOf(user) }), services))).toBe("not-signed-in");
    expect(await refusal(startSetup(post({ phone: PHONE }, { cookie }), services))).toBe("accepted");
    expect(dialled).toHaveLength(1);
    advance(11 * 60_000);
    expect(await refusal(startSetup(post({ phone: PHONE }, { cookie }), services))).toBe("sign-in-again");
  });

  it("only watches a Phoenix account for someone who signed in with a wallet", async () => {
    const { services, connect } = testServices();
    await connect({ account: "play" }, "g:someone");
    const cookie = sessionCookie(services, "g:someone")["set-cookie"].split(";")[0];
    expect(await refusal(saveSettings(post({ account: "phoenix" }, { cookie }), services))).toBe("no-account");
  });

  it("needs the cookie to change anything", async () => {
    const { services } = testServices();
    expect(await refusal(saveSettings(post({ paused: true }), services))).toBe("signed-out");
  });
});
