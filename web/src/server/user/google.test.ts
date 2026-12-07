import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { googleCheck } from "./google";

const NOW = 1_796_600_000_000;
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const { privateKey: anotherKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");
const good = { iss: "https://accounts.google.com", aud: "our-client", sub: "1234567890", iat: NOW / 1000 - 5, exp: NOW / 1000 + 3600, email: "someone@example.com" };

function token(change: object = {}, head: object = {}, key = privateKey) {
  const signed = `${encode({ alg: "RS256", kid: "one", ...head })}.${encode({ ...good, ...change })}`;
  return `${signed}.${sign("RSA-SHA256", Buffer.from(signed), key).toString("base64url")}`;
}

function check() {
  const load = vi.fn<typeof fetch>(async () => Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "one", alg: "RS256", use: "sig" }] }));
  return { load, google: googleCheck("our-client", () => NOW, load) };
}

describe("signing in with Google", () => {
  it("accepts a genuine token for this site, and asks for Google's keys once", async () => {
    const { google, load } = check();
    expect(await google.subjectOf(token())).toBe("1234567890");
    expect(await google.subjectOf(token({ iss: "accounts.google.com" }))).toBe("1234567890");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["for another site", token({ aud: "another-client" })],
    ["from someone else", token({ iss: "https://evil.example" })],
    ["that has expired", token({ exp: NOW / 1000 - 61 })],
    ["from the future", token({ iat: NOW / 1000 + 120 })],
    ["signed with another key", token({}, {}, anotherKey)],
    ["with a key that Google doesn't have", token({}, { kid: "two" })],
    ["without a signature", `${encode({ alg: "none", kid: "one" })}.${encode(good)}.`],
    ["signed with the public key as a password", token({}, { alg: "HS256" })],
    ["whose person was swapped", token().replace(/\.[^.]+\./, `.${encode({ ...good, sub: "someone else" })}.`)],
    ["that isn't one", "hello"],
    ["with extra parts", `${token()}.more`],
  ])("refuses a token %s", async (_, forged) => expect(await check().google.subjectOf(forged)).toBeNull());

  it("doesn't ask Google again for every unknown key", async () => {
    const { google, load } = check();
    for (let ask = 0; ask < 5; ask++) await google.subjectOf(token({}, { kid: `made up ${ask}` }));
    expect(load).toHaveBeenCalledTimes(1);
  });
});
