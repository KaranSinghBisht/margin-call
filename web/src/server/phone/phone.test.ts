import { describe, expect, it, vi } from "vitest";
import { isFromTwilio, twilioSignature } from "./signature";
import { twilioPhone } from "./twilio";
import { askForDigits, escapeXml, goTo, listen, rejectCall, sayAndHangUp, sayThenGo } from "./twiml";
import { forTheEar, languageOf, voiceIn } from "./voice";

describe("Twilio's signature", () => {
  const url = "https://mycompany.com/myapp.php?foo=1&bar=2";
  const fields = (phone = "+12349013030") =>
    new URLSearchParams({ To: "+18005551212", From: phone, Digits: "1234", CallSid: "CA1234567890ABCDE", Caller: phone });

  it("matches Twilio's published examples", () => {
    expect(twilioSignature("12345", url, fields())).toBe("0/KCTR6DLpKmkAf8muzZqo1nDgQ=");
    expect(twilioSignature("12345", url, fields("+14158675309"))).toBe("RSOYDt4T1cUTdK1PDd93/VVr8B8=");
  });

  it("accepts only the exact URL, fields and token", () => {
    const signature = twilioSignature("12345", url, fields());
    expect(isFromTwilio("12345", signature, url, fields())).toBe(true);
    const changed = fields();
    changed.set("Digits", "1");
    const added = fields();
    added.set("Extra", "1");
    expect(isFromTwilio("12345", signature, url, changed)).toBe(false);
    expect(isFromTwilio("12345", signature, url, added)).toBe(false);
    expect(isFromTwilio("12345", signature, `${url}&x=1`, fields())).toBe(false);
    expect(isFromTwilio("54321", signature, url, fields())).toBe(false);
  });

  it.each([null, "", "short", "0/KCTR6DLpKmkAf8muzZqo1nDgQ", "é".repeat(28)])("refuses %j", (signature) => {
    expect(isFromTwilio("12345", signature, url, fields())).toBe(false);
  });
});

describe("TwiML", () => {
  const voice = voiceIn("en-IN", null);
  const nasty = `</Say><Dial>+1900</Dial> & "quotes" 'too' \u0007\u0000`;

  it("escapes everything", () => {
    expect(escapeXml(nasty)).toBe("&lt;/Say&gt;&lt;Dial&gt;+1900&lt;/Dial&gt; &amp; &quot;quotes&quot; &apos;too&apos; ");
    expect(escapeXml("lone \ud800 surrogate, emoji \u{1f600}")).toBe("lone  surrogate, emoji \u{1f600}");
    for (const twiml of [listen(nasty, voice, `https://a.b/?x="><Dial>`), sayThenGo(nasty, voice, "https://a.b/?a=1&b=<2>"), askForDigits(nasty, voice, 6, nasty), sayAndHangUp(nasty, { ...voice, name: `"><Dial>` }), goTo(nasty)]) {
      expect(twiml).not.toContain("<Dial>");
      expect(twiml.match(/<Response>/g)).toHaveLength(1);
    }
  });

  it("listens for a key or a sentence, and hears silence too", () => {
    const twiml = listen("Your SOL long is 5 percent from liquidation.", voice, "https://a.b/turn?t=abc&u=1");
    expect(twiml).toContain('<Gather input="dtmf speech" numDigits="1"');
    expect(twiml).toContain('actionOnEmptyResult="true"');
    expect(twiml).toContain('language="en-IN"');
    expect(twiml).toContain('action="https://a.b/turn?t=abc&amp;u=1"');
    expect(twiml).toContain('<Say voice="Polly.Brian-Neural">Your Sol long is 5 percent from liquidation.</Say>');
  });

  it("rejects without answering", () => expect(rejectCall()).toBe('<?xml version="1.0" encoding="UTF-8"?><Response><Reject reason="busy"/></Response>'));
});

describe("voices", () => {
  it("listens for the accent of the number's country: en-IN on +91, en-US elsewhere", () => {
    expect(voiceIn(languageOf("+919876543210"), null)).toEqual({ language: "en-IN", name: "Polly.Brian-Neural" });
    expect(voiceIn(languageOf("+12025550123"), null)).toEqual({ language: "en-US", name: "Polly.Brian-Neural" });
    expect(voiceIn("en-IN", "Google.en-GB-Chirp3-HD-Charon").name).toBe("Google.en-GB-Chirp3-HD-Charon");
  });

  it("says tickers as words when they can be", () => {
    expect(forTheEar("SOL, DOGE, XRP, K BONK and USDC. I'm OK.")).toBe("Sol, Doge, XRP, K Bonk and USDC. I'm OK.");
  });
});

describe("placing a call", () => {
  const config = { accountSid: "AC123", authToken: "secret", from: "+15550001111" };
  const call = { to: "+919876543210", url: "https://a.b/voice?t=1", statusCallback: "https://a.b/status" };
  const created = () => new Response("{}", { status: 201 });
  const refused = (code: number, status = 400) => Response.json({ code, message: "The number +919876543210 is unverified." }, { status });
  const fields = (init?: RequestInit) => Object.fromEntries(init!.body as URLSearchParams);

  it("sends few fields, and has Twilio end a call that never would", async () => {
    const send = vi.fn<typeof fetch>(async () => created());
    await twilioPhone(config, send).placeCall(call);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    expect(url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC123/Calls.json");
    expect(fields(init)).toEqual({ To: call.to, From: config.from, Twiml: goTo(call.url), StatusCallback: call.statusCallback, TimeLimit: "600" });
  });

  it("tries a URL when Twilio refuses inline TwiML", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(refused(20001)).mockResolvedValueOnce(created());
    await twilioPhone(config, send).placeCall(call);
    expect(fields(send.mock.calls[1][1])).toEqual({ To: call.to, From: config.from, Url: call.url, StatusCallback: call.statusCallback, TimeLimit: "600" });
  });

  it.each([
    ["an unverified number", async () => refused(21219), /^Twilio answered 400, code 21219$/],
    ["wrong credentials", async () => refused(20003, 401), /^Twilio answered 401, code 20003$/],
    ["an outage", async () => new Response("oops", { status: 500 }), /^Twilio answered 500$/],
    ["a timeout", async () => Promise.reject(new DOMException("timed out", "TimeoutError")), /timed out/],
  ])("never dials twice after %s, or repeats the number", async (_, response, message) => {
    const send = vi.fn<typeof fetch>(response);
    await expect(twilioPhone(config, send).placeCall(call)).rejects.toThrow(message);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
