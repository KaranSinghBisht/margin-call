import { generateKeyPairSync, sign } from "node:crypto";
import { getAddressDecoder } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { connectMessage } from "@/core";
import { HttpError } from "../http/http";
import { person, PHONE, SITE, testServices, WALLET, webhook } from "../testServices";
import { changeSettings, getLine, removeLine } from "./lines";
import { showDesk } from "../app/desk";
import { sessionCookie } from "../user/session";
import { ringMe, saveSettings } from "./manage";
import { confirmSetup, readOutCode, startSetup } from "./setup";

const HOST = new URL(SITE).host;

function newWallet() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const wallet = getAddressDecoder().decode(Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url"));
  return { wallet, signText: (text: string) => sign(null, Buffer.from(text), privateKey).toString("base64") };
}

const post = (body: object, headers: Record<string, string> = {}) =>
  new Request(`${SITE}/api/line`, { method: "POST", body: JSON.stringify(body), headers: { host: HOST, origin: SITE, "content-type": "application/json", ...headers } });

function proof(now: number, host = HOST) {
  const { wallet, signText } = newWallet();
  const signedAt = new Date(now).toISOString();
  return { wallet, phone: PHONE, signedAt, signature: signText(connectMessage({ host, wallet, phone: PHONE, signedAt })) };
}

const refusal = (attempt: Promise<Response>) => attempt.then(() => "accepted", (error: unknown) => (error instanceof HttpError ? error.code : error));

/** Connects a phone the way a person would, and returns the browser's cookie. */
async function connectByPhone() {
  const test = testServices();
  const { services, dialled } = test;
  const { setup } = await (await startSetup(post(proof(services.now())), services)).json();
  const answering = person(services, dialled[0]);
  const offer = await answering.pickUp();
  const code = /code is: ((?:\d\. ){6})/.exec(await answering.press("5"))![1].replace(/\D/g, "");
  return { ...test, setup, offer, code };
}

describe("connecting a phone", () => {
  it("takes a signature and the code from the call", async () => {
    const { services, dialled, setup, offer, code } = await connectByPhone();
    expect(dialled).toHaveLength(1);
    expect(dialled[0].to).toBe(PHONE);
    expect(offer).not.toMatch(/\d/); // A voicemail that records this learns nothing.

    const done = await confirmSetup(post({ setup, code }), services);
    const cookie = done.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly; SameSite=Strict; Secure$/);
    const seen = await (await showDesk(new Request(SITE, { headers: { cookie: cookie.split(";")[0] } }), services)).text();
    expect(JSON.parse(seen)).toMatchObject({ kind: "wallet", line: { phone: "+91 •••• 3210", settings: { account: "play", callLinePct: 5, paused: false }, credit: { left: 1200, of: 1200 } } });
    expect(seen).not.toContain(PHONE.slice(3, 9));
  });

  it("gives up after five wrong codes, even if the sixth is right", async () => {
    const { services, setup, code } = await connectByPhone();
    const wrong = code === "000000" ? "111111" : "000000";
    for (const triesLeft of [4, 3, 2, 1, 0]) {
      expect(await (await confirmSetup(post({ setup, code: wrong }), services)).json()).toEqual({ error: "wrong-code", triesLeft });
    }
    expect(await refusal(confirmSetup(post({ setup, code }), services))).toBe("expired");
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

  it("rings one number at most three times an hour, whoever asks", async () => {
    const { services, placeCall } = testServices();
    const asks = [];
    for (let ask = 0; ask < 4; ask++) asks.push(await refusal(startSetup(post(proof(services.now())), services)));
    expect(asks).toEqual(["accepted", "accepted", "accepted", "too-many"]);
    expect(placeCall).toHaveBeenCalledTimes(3);
  });

  it("only reads the code to Twilio", async () => {
    const { services, dialled } = testServices();
    await startSetup(post(proof(services.now())), services);
    expect((await readOutCode(webhook(dialled[0].url, {}, "a guessed token"), services)).status).toBe(403);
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
