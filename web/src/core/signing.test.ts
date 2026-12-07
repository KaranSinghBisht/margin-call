import { describe, expect, it } from "vitest";
import { connectMessage, signInMessage, toE164 } from "./signing";

const request = { host: "margincall.example", wallet: "Cu7JZ8C7pZfPGtoXKT9NbXbSoPmvPkyDsqPMCSkBDFh5", signedAt: "2026-12-07T03:00:00.000Z" };

describe("the text a wallet signs", () => {
  it("names the site, the phone, the wallet and the time", () => {
    expect(connectMessage({ ...request, phone: "+919876543210" })).toBe(
      `Connect this phone to Margin Call on margincall.example.

Phone: +919876543210
Wallet: Cu7JZ8C7pZfPGtoXKT9NbXbSoPmvPkyDsqPMCSkBDFh5
Time: 2026-12-07T03:00:00.000Z

This only proves the wallet is yours. It can't move money or place trades.`,
    );
    expect(signInMessage(request)).toContain("Sign in to Margin Call on margincall.example.");
  });
});

describe("toE164", () => {
  it.each([
    ["+91 98765 43210", "+919876543210"], ["+1 (202) 555-0123", "+12025550123"], ["+44.20.7946.0958", "+442079460958"],
    ["9876543210", null], ["+0123456789", null], ["+1234567", null], ["+1234567890123456", null], ["+91 98765 4321O", null], ["", null],
  ])("%j → %j", (input, phone) => expect(toE164(input)).toBe(phone));
});
