/** What it costs. The free minutes are the ones the server counts. The paid plans aren't on sale yet. */

export const FREE_MINUTES = 20;

/** Twilio's list prices on December 7, 2026, per minute: its live voice, and a call from our number to a mobile phone in India. */
const VOICE_USD = 0.07;
const TO_INDIA_USD = 0.0496;

/** What a call costs us per minute, in dollars. */
export const minuteCost = (carrierUsd = TO_INDIA_USD) => VOICE_USD + carrierUsd;

export interface Plan {
  name: string;
  usdAMonth: number;
  /** To talk with. Warnings about real positions don't use any. */
  minutes: number;
  talk: string;
  has: readonly { what: string; planned?: boolean }[];
}

export const PLANS: readonly Plan[] = [
  {
    name: "Free",
    usdAMonth: 0,
    minutes: FREE_MINUTES,
    talk: `${FREE_MINUTES} minutes to talk`,
    has: [{ what: "Rings before your Phoenix position is liquidated" }, { what: "Cut, close or hold from the call" }, { what: "$1,000 of play money to practise with" }],
  },
  {
    name: "Night shift",
    usdAMonth: 9,
    minutes: 60,
    talk: "An hour to talk, every month",
    has: [{ what: "Everything in Free" }, { what: "Updates every few hours and a daily briefing" }, { what: "Rings a second phone if you sleep through it", planned: true }],
  },
  {
    name: "Trading desk",
    usdAMonth: 29,
    minutes: 180,
    talk: "Three hours to talk, every month",
    has: [{ what: "Everything in Night shift" }, { what: "Five wallets on one line", planned: true }, { what: "Rings everyone on your desk", planned: true }],
  },
];

/** What a plan's minutes cost us if they're all used, on calls to India. */
export const atCost = ({ minutes }: Plan) => Math.round(minutes * minuteCost());
