/** What it costs. The free minutes are the ones the server counts. The paid plans aren't on sale yet. */

export const FREE_MINUTES = 20;

export interface Plan {
  name: string;
  for: string;
  usdAMonth: number;
  /** To talk with. Warnings about real positions don't use any. */
  minutes: number;
  talk: string;
  has: readonly { what: string; planned?: boolean }[];
}

export const PLANS: readonly Plan[] = [
  {
    name: "Free",
    for: "For any Phoenix trader.",
    usdAMonth: 0,
    minutes: FREE_MINUTES,
    talk: `${FREE_MINUTES} minutes to talk`,
    has: [{ what: "Rings before your position is liquidated" }, { what: "Cut, close or hold from the call" }, { what: "$1,000 of play money to practise with" }],
  },
  {
    name: "Night shift",
    for: "For active traders.",
    usdAMonth: 9,
    minutes: 60,
    talk: "60 minutes to talk, every month",
    has: [{ what: "Everything in Free" }, { what: "The minutes come back every month, for updates and a daily briefing" }, { what: "Rings a second phone too", planned: true }],
  },
  {
    name: "Trading desk",
    for: "For teams.",
    usdAMonth: 29,
    minutes: 240,
    talk: "240 minutes to talk, every month",
    has: [{ what: "Everything in Night shift" }, { what: "Five wallets on one line", planned: true }, { what: "Rings everyone on your desk", planned: true }],
  },
];
