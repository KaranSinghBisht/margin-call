import { describe, expect, it } from "vitest";
import { classify, normalize, spokenKey, type Intent } from "./intent";

const hear = (text: string) => classify(normalize(text));

const PHRASES: Record<string, string[]> = {
  summary: ["How am I doing?", "How's it going?", "How is my position?", "What's happening?", "How's SOL doing?", "Give me an update", "How are things looking"],
  pnl: ["What's my profit?", "Am I up or down?", "How much have I lost?", "What's my PnL?", "Am I making money?", "Am I in the red?", "How much am I down?", "what's my P and L"],
  price: ["What's the price?", "Where's SOL trading?", "What's SOL at?", "How much is bitcoin?", "where is it now"],
  distance: ["How close am I to liquidation?", "Where do I get liquidated?", "What's my liquidation price?", "Am I safe?", "How far away is it?", "Am I about to get rekt?", "How much room do I have?"],
  entry: ["Where did I get in?", "What's my entry?", "What price did I buy at?", "What was my average price?"],
  size: ["How big is my position?", "How many SOL do I have?", "What's my size?", "Did it go through?"],
  funding: ["How much funding have I paid?", "What's the funding?"],
  balance: ["What's my balance?", "How much money do I have?", "What's my account worth?"],
  positions: ["What positions do I have?", "What am I holding?", "List my positions"],
  leverage: ["What's my leverage?", "How leveraged am I?"],
  stopLoss: ["Do I have a stop loss?", "Is there a stop loss on it?"],
  advice: ["Should I close it?", "What would you recommend?", "Will it go up?", "Is it a good idea to hold?", "What do you think?", "Will SOL recover?"],
  cantDo: ["Add more collateral", "Deposit 500 dollars", "Withdraw everything", "Set a stop loss at 60", "Top it up"],
  order: ["Buy more", "Open a long", "Go short", "Double it", "Put 100 dollars on bitcoin"],
  alert: ["Call me when it hits 70", "Let me know if my account doubles"],
  laterOrder: ["Close it when it hits 80", "Sell at 75", "Cut it if it drops to 60", "Close it tomorrow", "sell it once it recovers"],
  howToCut: ["How do I close it?", "How can I cut it?"],
  leave: ["No", "Nope", "Don't touch it", "Do not close it", "Never mind", "Not now", "don't sell", "stop", "No thanks"],
  pause: ["Please hold", "Thanks. Please stay on the line.", "Hold on", "Wait a second", "One moment", "Hang on", "give me a minute", "um"],
  present: ["Hello?", "Yes", "Hello, who is this?", "Yeah, I'm here", "Hi"],
  voicemail: ["Hi, you've reached Sam. Please leave a message after the tone.", "The person you are calling is not available", "Your call has been forwarded to voicemail", "Leave your name, number and reason for calling after the beep", "At the tone, please record your message"],
  screener: [
    "Hi, if you record your name and reason for calling, I'll see if this person is available.",
    "Hi, the person you're calling is using a screening service from Google. Go ahead and say your name and why you're calling.",
    "Please state your name after the tone, and Google Voice will try to connect you",
    "Please hold while I try to connect you",
  ],
  repeat: ["What?", "Say that again", "Sorry?", "Repeat that", "I didn't catch that", "What did you say?"],
  help: ["Help", "What can you do?", "What can I ask?", "what are my options"],
  goodbye: ["Bye", "That's all", "Goodbye", "I'm done", "Hang up", "thanks, bye"],
  thanks: ["Okay", "Thanks", "Cool, thank you", "Alright"],
  unknown: ["Tell a joke", "Maybe", "purple monkey dishwasher", "who won the cricket", "explain perps to me"],
};

describe("classify", () => {
  for (const [kind, phrases] of Object.entries(PHRASES)) {
    it.each(phrases)(`${kind}: %s`, (phrase) => expect(hear(phrase).kind).toBe(kind));
  }

  it.each<[string, Intent]>([
    ["Cut it in half", { kind: "cut", amount: { by: "bps", bps: 5000 } }],
    ["Cut it", { kind: "cut", amount: { by: "bps", bps: 5000 } }],
    ["Close it", { kind: "cut", amount: { by: "bps", bps: 10_000 } }],
    ["Close half", { kind: "cut", amount: { by: "bps", bps: 5000 } }],
    ["Sell everything", { kind: "cut", amount: { by: "bps", bps: 10_000 } }],
    ["Get me out", { kind: "cut", amount: { by: "bps", bps: 10_000 } }],
    ["Trim a quarter", { kind: "cut", amount: { by: "bps", bps: 2500 } }],
    ["Reduce it by a third", { kind: "cut", amount: { by: "bps", bps: 3334 } }],
    ["Sell three quarters of it", { kind: "cut", amount: { by: "bps", bps: 7500 } }],
    ["Cut 30 percent", { kind: "cut", amount: { by: "bps", bps: 3000 } }],
    ["Sell twenty SOL", { kind: "cut", amount: { by: "size", size: 20 } }],
    ["Sell 500 dollars worth", { kind: "cut", amount: { by: "usd", usd: 500 } }],
    ["Can you close it please", { kind: "cut", amount: { by: "bps", bps: 10_000 } }],
    ["What if I cut it in half?", { kind: "cutPreview", amount: { by: "bps", bps: 5000 } }],
    ["What happens if I close it", { kind: "cutPreview", amount: { by: "bps", bps: 10_000 } }],
  ])("cut: %s", (phrase, intent) => expect(hear(phrase)).toEqual(intent));

  it.each<[string, Intent]>([
    ["Hold", { kind: "hold", minutes: 60, capped: false }],
    ["Hold it for twenty five minutes", { kind: "hold", minutes: 25, capped: false }],
    ["Leave it alone for half an hour", { kind: "hold", minutes: 30, capped: false }],
    ["Hold for an hour", { kind: "hold", minutes: 60, capped: false }],
    ["Hold for two hours", { kind: "hold", minutes: 60, capped: true }],
    ["Let it ride", { kind: "hold", minutes: 60, capped: false }],
    ["Hold it until tomorrow", { kind: "hold", minutes: 60, capped: true }],
  ])("hold: %s", (phrase, intent) => expect(hear(phrase)).toEqual(intent));

  it.each<[string, Intent]>([
    ["What if it goes to 60?", { kind: "whatIf", target: { by: "price", price: 60 } }],
    ["What if SOL drops from 66 to 60 dollars", { kind: "whatIf", target: { by: "price", price: 60 } }],
    ["What if it drops 10 percent?", { kind: "whatIf", target: { by: "percent", percent: -10 } }],
    ["What happens if it's up five percent", { kind: "whatIf", target: { by: "percent", percent: 5 } }],
    ["What if it moves 10 percent against me", { kind: "whatIf", target: { by: "against", percent: 10 } }],
    ["What if it falls by five dollars", { kind: "whatIf", target: { by: "dollars", dollars: -5 } }],
    ["What if it falls another 5 dollars", { kind: "whatIf", target: { by: "dollars", dollars: -5 } }],
    ["What if bitcoin hits 80k?", { kind: "whatIf", target: { by: "price", price: 80_000 } }],
    ["What am I worth at 75?", { kind: "whatIf", target: { by: "price", price: 75 } }],
    ["What about 75?", { kind: "whatIf", target: { by: "price", price: 75 } }],
    ["What if it dumps to 60", { kind: "whatIf", target: { by: "price", price: 60 } }],
    ["What if it doubles?", { kind: "whatIf", target: { by: "percent", percent: 100 } }],
  ])("what if: %s", (phrase, intent) => expect(hear(phrase)).toEqual(intent));

  it("never turns a question, a doubt or a refusal into a cut", () => {
    const phrases = [
      "Should I cut it?", "Don't cut it", "Maybe close it?? I don't know, should I", "How do I cut it", "Did you cut it?", "Is it closed?",
      "What if I sell half", "Why did you sell it", "Close it when it hits 80", "I never want to close it, do not sell", "how much would it cut",
    ];
    for (const phrase of phrases) expect([phrase, hear(phrase).kind]).not.toEqual([phrase, "cut"]);
  });
});

describe("spokenKey", () => {
  it.each([["one", 1], ["Two.", 2], ["press three", 3], ["1", 1], ["option 2 please", 2]] as const)("%s", (text, key) =>
    expect(spokenKey(normalize(text))).toBe(key),
  );
  it.each(["no one", "one second", "twenty one", "four", "one or two"])("not a key: %s", (text) => expect(spokenKey(normalize(text))).toBeNull());
});
