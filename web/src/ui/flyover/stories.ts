import { dollars, percent } from "../format";
import { ACCOUNT, cutOf, LEVERAGE } from "../night/replay";
import type { BeatName } from "./timeline";

export interface Line {
  from: "it" | "you";
  text: string;
}

export interface Story {
  title: string;
  text?: string;
  /** A phone call, one line at a time as you scroll. */
  call?: readonly Line[];
}

const cut = cutOf("half");
const roomAfter = cut?.distanceAfterBps ? percent(cut.distanceAfterBps / 100, 0) : "much further";

export const STORIES: Record<BeatName, Story> = {
  position: {
    title: `11 PM. You go long ${ACCOUNT.size} SOL.`,
    text: `${dollars(ACCOUNT.collateralUsd)} of your own money, at ${LEVERAGE} times leverage. Each cube is one SOL.`,
  },
  sleep: { title: "Then you go to bed.", text: "The market stays open." },
  code: { title: "Or you’re shipping your next project.", text: "The chart is three tabs away. You’re in the other window." },
  game: { title: "Or you’re finally playing GTA VI.", text: "Five stars, and the police right behind you. Nobody checks a liquidation price now." },
  crash: { title: "SOL starts to fall.", text: "This is the real price, in ten-minute candles. The red line is where your position gets liquidated." },
  ring: { title: "So it calls you.", text: "A phone call gets through when a notification doesn’t." },
  gamer: {
    title: "The gamer was short.",
    call: [
      { from: "it", text: "Your account has doubled. You asked me to call when it did. Do you want out?" },
      { from: "you", text: "Close it." },
      { from: "it", text: "That closes your whole short. This is real money, so press 9 to confirm." },
      { from: "you", text: "9" },
    ],
  },
  coder: {
    title: "The coder has a plan.",
    call: [
      { from: "it", text: "SOL is 5% from liquidating you. Cut it, close it or hold?" },
      { from: "you", text: "Hold it for half an hour." },
      { from: "it", text: "I’ll leave it alone for half an hour. If it gets much closer, I’ll call again." },
    ],
  },
  sleeper: {
    title: "And you, half asleep, press 1.",
    call: [
      { from: "it", text: "SOL is 5% from liquidating you. Press 1 to cut it in half." },
      { from: "you", text: "1" },
      { from: "it", text: `Done. You have ${ACCOUNT.size / 2} SOL left, ${roomAfter} from liquidation. Go back to sleep.` },
    ],
  },
};
