import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { solLong } from "@/core/testFacts";
import { actOnPlay } from "../play/play";
import { deskOf } from "../app/desk";
import { person, SOL, send, testServices, WALLET } from "../testServices";
import { twilioSignature } from "../phone/signature";
import { watchPass } from "../watch/pass";
import { ringBack } from "../call/place";
import { refusal } from "./connect";
import type { ToTwilio } from "./messages";
import { LiveCall } from "./session";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Test = ReturnType<typeof testServices>;

/** Picks up and connects the live voice, the way Twilio would. */
async function connect(test: Test, call = test.dialled[0]) {
  const { twiml } = await send(test.services, call.url);
  const attribute = (name: string) => new RegExp(`${name}="([^"]*)"`).exec(twiml)?.[1].replace(/&amp;/g, "&").replace(/&apos;/g, "'") ?? "";
  const id = attribute('Parameter name="call" value');
  const sent: ToTwilio[] = [];
  const close = vi.fn();
  const line = new LiveCall(test.services, { send: (message) => void sent.push(message), close });
  const setup = (connectionType = "initial", on = line) => on.receive({ type: "setup", connectionType, customParameters: { call: id } });
  await setup();
  const hear = async (run: () => Promise<void>) => {
    const from = sent.length;
    await run();
    return sent.slice(from).map((message) => (message.type === "text" ? message.token : "[end]")).join("");
  };
  /** Time passes for the server's clock and its timers. */
  const pass = async (ms: number) => {
    test.advance(ms);
    await vi.advanceTimersByTimeAsync(ms);
  };
  return {
    twiml, greeting: attribute("welcomeGreeting"), after: attribute("action"), id, sent, close, setup, line, pass, hear,
    say: (voicePrompt: string) => hear(() => line.receive({ type: "prompt", voicePrompt, last: true })),
    press: (digit: string) => hear(() => line.receive({ type: "dtmf", digit })),
    quiet: (ms: number) => hear(() => pass(ms)),
  };
}

async function warning(change: Parameters<typeof testServices>[0] = {}) {
  const test = testServices(change);
  test.services.desk.liveVoice = "on";
  await test.connect();
  await watchPass(test.services);
  return { ...test, ...(await connect(test)) };
}

async function playing() {
  const test = testServices({ quotes: [SOL] });
  test.services.desk.liveVoice = "on";
  const line = await test.connect({ account: "play" });
  await ringBack(test.services, "Cu7JZ8C7pZfPGtoXKT9NbXbSoPmvPkyDsqPMCSkBDFh5", line);
  return { ...test, ...(await connect(test)) };
}

describe("a warning on the live voice", () => {
  it("shows the call on the person's own dashboard while it happens, and for a moment after", async () => {
    const test = testServices({ quotes: [SOL] });
    test.services.desk.liveVoice = "on";
    await test.connect({ account: "play" });
    await actOnPlay(test.services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 400, price: SOL.price }, "site");
    const talk = async () => (await deskOf(test.services, WALLET)).talk;
    await watchPass(test.services);
    expect(await deskOf(test.services, WALLET)).toMatchObject({ onThePhone: true, talk: null });
    const { pass, press, say } = await connect(test);
    expect(await talk()).toEqual([{ from: "it", text: expect.stringMatching(/^It's Margin Call\. Your SOL long is .* Press 1 to cut/) }]);
    await pass(12_000);
    await press("1");
    await pass(8_000);
    await say("No, thank you");
    expect((await talk())!.slice(1)).toEqual([
      { from: "you", text: "1" }, { from: "it", text: expect.stringMatching(/Cutting your SOL long in half now\. Done\./) }, { from: "you", text: "No, thank you" }, { from: "it", text: expect.stringMatching(/Bye\.$/) },
    ]);
    await person(test.services, test.dialled[0]).hangUp("completed", 40);
    await watchPass(test.services);
    expect(await deskOf(test.services, WALLET)).toMatchObject({ onThePhone: false, talk: { length: 5 } });
    test.advance(30_000);
    expect(await talk()).toBeNull();
  });

  it("starts with the same words, spelled out for the voice", async () => {
    const { twiml, greeting } = await warning();
    expect(greeting).toContain("Press one to cut it in half, two to close it, or three to hold.");
    expect(twiml).toContain('url="wss://margincall.example/api/phone/live"');
    expect(twiml).toContain('voice="L0Dsvb3SLTyegXwtm47J-v4"');
    expect(twiml).toContain('transcriptionLanguage="en-IN" ttsLanguage="en-GB"');
    expect(twiml).toContain('reportInputDuringAgentSpeech="any"');
  });

  it("cuts the position when the person presses 1, and says how it went", async () => {
    const { world, guard, press } = await warning();
    world.onSent = () => void (world.positions = [{ ...solLong, size: 28, liquidationPrice: 58.97, distancePct: 11.9 }]);
    expect(await press("1")).toContain("You have twenty-eight Sol left.");
    expect(guard.cut).toHaveBeenCalledTimes(1);
  });

  it("ignores keys pressed while it's working", async () => {
    const { guard, line } = await warning();
    await Promise.all([line.receive({ type: "dtmf", digit: "1" }), line.receive({ type: "dtmf", digit: "1" }), line.receive({ type: "dtmf", digit: "2" })]);
    expect(guard.cut).toHaveBeenCalledTimes(1);
  });

  it("doesn't apologise for a stray sound while it's talking, and still takes the key", async () => {
    const { twiml, guard, pass, say, press } = await warning();
    expect(twiml).toContain('echoPromptFiltering="true"');
    await pass(2_000);
    for (const sound of ["Beep.", "Mhmm.", "It's margin call.", ""]) expect(await say(sound)).toBe("");
    expect(await press("1")).toContain("Cutting your Sol long in half now.");
    expect(guard.cut).toHaveBeenCalledTimes(1);
  });

  it("reads out the keys again if a stray sound cut it off", async () => {
    const { line, pass, say, quiet } = await warning();
    await pass(2_000);
    await line.receive({ type: "interrupt" });
    expect(await say("Beep.")).toBe("");
    expect(await quiet(1_300)).toMatch(/^Press one to cut .* in half, two to close it, or three to hold\.$/);
  });

  it("still answers when something unclear is said after it has finished", async () => {
    const { pass, say } = await warning();
    await pass(16_000);
    expect(await say("Beep.")).toContain("Sorry");
  });

  it("takes its own menu coming back for an echo, and the key that follows for an answer", async () => {
    for (const echo of ["or three to hold", "press one to cut it in half, two to close it", "Your Sol long is 5 percent from liquidation"]) {
      const { guard, pass, say, press } = await warning();
      await pass(9_000);
      expect(await say(echo)).toBe("");
      await pass(1_000);
      expect(await press("1")).toContain("Cutting your Sol long in half now.");
      expect(guard.cut).toHaveBeenCalledTimes(1);
    }
  });

  it("sells nothing when a 1 could be for the menu or for the question after it", async () => {
    const { guard, pass, say, press } = await warning();
    await pass(9_000);
    expect(await say("hold it for an hour")).toContain("This is real money, so press nine to confirm.");
    await pass(2_500);
    expect(await press("1")).toMatch(/^Okay\. Nothing was changed\. .*press one to cut/i);
    expect(guard.cut).not.toHaveBeenCalled();
    expect(guard.hold).not.toHaveBeenCalled();
    expect(await press("1")).toContain("Cutting your Sol long in half now.");
  });

  it("reads the menu again with play money, until the new question could have been heard", async () => {
    const test = testServices({ quotes: [SOL] });
    test.services.desk.liveVoice = "on";
    await test.connect({ account: "play" });
    await actOnPlay(test.services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 400, price: SOL.price }, "site");
    await watchPass(test.services);
    const { pass, say, press } = await connect(test);
    await pass(9_000);
    expect(await say("hold it for an hour")).toContain("leaves it alone");
    await pass(1_900);
    expect(await press("1")).toMatch(/^Press one to cut .* in half, two to close it, or three to hold\.$/);
    await pass(400);
    expect(await press("1")).toContain("Cutting your Sol long in half now.");
  });

  it("goes ahead at once when the echo and the key mean the same", async () => {
    const { guard, pass, say, press } = await warning();
    await pass(9_000);
    expect(await say("cut it in half")).toContain("to confirm");
    await pass(400);
    expect(await press("1")).toContain("Cutting your Sol long in half now.");
    expect(guard.cut).toHaveBeenCalledTimes(1);
  });

  it("answers from an account it has ready", async () => {
    const { services, pass, say } = await warning();
    await pass(2_000);
    const reads = services.phoenix.readAccount.mock.calls.length;
    services.phoenix.readAccount.mockImplementation(() => new Promise(() => undefined));
    expect(await say("how far am I from liquidation")).toContain("percent");
    expect(services.phoenix.readAccount.mock.calls.length).toBeGreaterThanOrEqual(reads);
  });

  it("asks once when nobody answers, then hangs up", async () => {
    const { quiet } = await warning();
    expect(await quiet(40_000)).toMatch(/^Are you there\? Press one .* I'll keep watching\.\[end\]$/);
  });

  it("doesn't count someone who is still talking as silent", async () => {
    const { line, quiet, sent } = await warning();
    for (let second = 0; second < 30; second += 5) {
      await line.receive({ type: "prompt", voicePrompt: "well you know", last: false });
      await quiet(5_000);
    }
    expect(sent).toEqual([]);
  });
});

describe("trading on the live voice", () => {
  it("buys after a read-back and a yes", async () => {
    const { say, pass } = await playing();
    expect(await say("buy 2 sol")).toContain("That buys two Sol");
    await pass(3_000);
    expect(await say("yes, confirm")).toContain("Done.");
  });

  it("reads it back again when the yes comes before it could be heard", async () => {
    const { say, pass } = await playing();
    await say("buy 2 sol");
    await pass(400);
    expect(await say("yes")).toContain("That buys two Sol");
    await pass(3_000);
    expect(await say("yes")).toContain("Done.");
  });

  it("lets a model put unusual words into plain ones, and still asks", async () => {
    const { model, say } = await playing();
    model.answer.mockResolvedValue({ means: "buy 2 SOL" });
    expect(await say("chuck 2 of them solanas in the bag for me")).toMatch(/^Let me see\. That buys two Sol/);
    expect(model.answer.mock.calls[0]).toHaveLength(4);
  });
});

describe("when the live voice breaks", () => {
  const failed = { SessionStatus: "failed", ErrorCode: "39001" };
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));

  it("starts the call with the ordinary voice if it never connected", async () => {
    const test = testServices();
    test.services.desk.liveVoice = "on";
    await test.connect();
    await watchPass(test.services);
    const { twiml } = await send(test.services, test.dialled[0].url);
    const after = /action="([^"]*)"/.exec(twiml)![1].replace(/&amp;/g, "&");
    const { say, next } = await send(test.services, after, failed);
    expect(say).toContain("Press 1 to cut it in half");
    test.world.onSent = () => void (test.world.positions = [{ ...solLong, size: 28 }]);
    const cutting = await send(test.services, next!, { Digits: "1" });
    expect((await send(test.services, cutting.next!)).say).toContain("You have 28 Sol left.");
  });

  it("goes on where it was, but drops a trade that was waiting for a yes", async () => {
    const { services, guard, after, say } = await warning();
    await say("close it");
    const { say: heard, next } = await send(services, after, failed);
    expect(heard).toContain("Sorry, I lost you for a moment.");
    await send(services, next!, { SpeechResult: "yes" });
    expect(guard.cut).not.toHaveBeenCalled();
  });

  it("just hangs up after an ordinary ending", async () => {
    const { services, after } = await warning();
    expect((await send(services, after, { SessionStatus: "ended" })).twiml).toContain("<Response><Hangup/></Response>");
  });

  it("carries on over a new connection, and turns a stranger away", async () => {
    const { services, id, line, say, setup } = await warning();
    await say("close it");
    line.stop();
    const words: ToTwilio[] = [];
    const close = vi.fn();
    const second = new LiveCall(services, { send: (message) => void words.push(message), close });
    await setup("initial", second);
    expect(close).toHaveBeenCalledTimes(1);
    await setup("reconnect", second);
    await second.receive({ type: "prompt", voicePrompt: "what did you say", last: true });
    expect(JSON.stringify(words)).toContain("fifty-six Sol");
    const stranger = new LiveCall(services, { send: () => undefined, close });
    await stranger.receive({ type: "setup", connectionType: "reconnect", customParameters: { call: `${id}x` } });
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("only takes connections that Twilio signed", () => {
    const { services } = testServices();
    const sign = (url: string, token = services.desk.twilio.authToken) => twilioSignature(token, url, new URLSearchParams());
    expect(refusal(services, sign("wss://margincall.example/api/phone/live"))?.status).toBe(503);
    services.desk.liveVoice = "on";
    expect(refusal(services, sign("wss://margincall.example/api/phone/live"))).toBeNull();
    expect(refusal(services, sign("https://margincall.example/api/phone/live"))).toBeNull();
    expect(refusal(services, sign("wss://margincall.example/api/phone/live", "another token"))?.status).toBe(403);
    expect(refusal(services, null)?.status).toBe(403);
  });
});
