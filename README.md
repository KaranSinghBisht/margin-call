# Margin Call

Margin Call watches your perps on Phoenix, and your phone rings before you get liquidated. Press 1 to cut the position in
half, 2 to close it, 3 to hold. If you sleep through it, a program on Solana makes the cut you chose in advance.

You can also call it: "How am I doing?", "What if SOL drops to 60?", "Close it."

It knows your bets on prediction markets too, on World and through Jupiter. It rings when one wins or moves 20 cents. Ask "What are the odds SOL
goes up in the next hour?" and it tells you what World's traders pay for that right now. It answers "What are the odds
SOL hits 80?" with what the markets charge, and while a play position rides it offers cover: a bet that pays if the price keeps going the
wrong way, near your liquidation price.

Say "call me every two hours" and it does, with what your account gained or lost since the last call. Updates
wait between 11 PM and 8 AM. Or pick a time for a daily briefing.

**Try it: https://margin-call.app** · Built for the Solana Perps and Prediction Markets hackathon, December 2026.

![The dashboard while it's on the phone: SOL is 4.3% from liquidation, and the call offers a bet that pays if SOL keeps falling](docs/dashboard.png)

## For judges, in two minutes

No wallet, phone or sign-up needed. Open [the dashboard](https://margin-call.app/app), start with play money, press "Go long SOL at
5×", and drag "Crash the market" until the hill sinks under the dotted line. The page rings. Answer, press 3 to hold, and it offers you cover.
Then ask it something: "Why could I get liquidated?"

| We say | Check it here |
|---|---|
| The guard can only make a position smaller | It reads the position, sends a reduce-only order, and reads it again: [`cut.rs`](program/src/cut.rs). Up to 480 random and 1,000 corrupted cuts never grow or flip one: [`never_grows.rs`](program/tests/never_grows.rs) |
| The guard is on Solana mainnet | [`RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4`](https://solscan.io/account/RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4), since December 7, 2026. It's the file that [our checks](.github/workflows/check.yml) build and test: [compare them](program/README.md#on-mainnet) |
| It works on real positions | `cd web && pnpm install && pnpm rehearse <any Phoenix wallet>` asks mainnet what would happen if its owner switched the guard on and it cut the position. Nothing is signed or sent: [`rehearse.ts`](web/scripts/rehearse.ts) |
| A thief with our key can't rob you | [`attacks.rs`](program/tests/attacks.rs) and [`delegation.rs`](program/tests/delegation.rs), run against Phoenix's own mainnet programs. The site's break-in names the test behind each refusal |
| It rings real phones and understands speech | [`twilio.ts`](web/src/server/phone/twilio.ts) and the live voice in [`session.ts`](web/src/server/live/session.ts) |
| The AI can't invent a number or agree to a trade | Every number must be in your account: [`numberCheck.ts`](web/src/core/maths/numberCheck.ts). Its words go back through the same rules as yours, and it can't answer for you: [`reword.ts`](web/src/core/reword.ts) |
| Nothing said out loud can trade real money | The line can hear itself, so a spoken trade needs key 9, which no menu uses: `confirmation` in [`call.ts`](web/src/core/call.ts), tested under "real money" in [`call.test.ts`](web/src/core/call.test.ts) |
| Bets and odds are live | Read from World's API, [`reader.ts`](web/src/server/bets/world/reader.ts), and Jupiter's, [`jupiter.ts`](web/src/server/bets/jupiter.ts). World's country rules are in [`countries.ts`](web/src/server/bets/world/countries.ts). Cover is picked by [`cover.ts`](web/src/core/bets/cover.ts) |
| That night really happened | Phoenix's recorded prices and 332 liquidated wallets: [`count-liquidations.py`](data/count-liquidations.py) |

What isn't there yet: the guard hasn't been audited, and it hasn't cut a real position so far. Cover and bets on the site are play money.

## The night it's for

On the night of December 2 to 3, 2026, SOL fell from $71.25 to $62.41 while New York slept. Between 11 PM and noon, 332 wallets
were liquidated on Phoenix, and $2.4 million of positions were closed. By noon SOL was back at $68.47.

The front page replays that night for an account with $500, long 56 SOL at 8x:

| At 2:07 AM the phone rings, and you | At noon you have |
|---|---|
| press 1: cut it in half | $299, and 28 SOL still open |
| press 2: close it | $255 |
| press 3, or sleep through it: the program cuts half at 4:51 AM | $242, and 28 SOL still open |
| never had Margin Call: liquidated at 7:08 AM | $59 |

## How it works

1. **A watcher** reads your Phoenix positions from public data: every 15 seconds once one is within three times your line, and every minute until then. It never needs your private
   key. It's a script that has to keep running: if it stops, no phone rings, and somebody else has to ask for the backstop.
2. **The phone** rings when a position comes within 5% of liquidation, or the line you set. Up to three times, a minute apart.
   One phone gets at most 30 warning calls a day, plus 10 kept for when things get much worse.
3. **The guard**, a Solana program, holds the trade-only key of your Phoenix account. It reads the position and Phoenix's price
   on-chain, then sends one reduce-only order. If the position wouldn't end up smaller, the whole transaction fails.
4. **The backstop**: at 2% from liquidation, unless you said hold, anyone may ask the guard to make the cut you chose. It doesn't depend on
   our key. Our watcher asks too.
5. **Bets** come from World and from Jupiter's prediction API: anyone's positions and wins, World's "SOL up or down" markets for the next 5, 15 and 60
   minutes, and the "What price will SOL hit" markets that cover is taken from. World isn't available in some countries, the US and UK among them.
   There we leave it out: by location on the site, and by the number's country on the phone. We only read them. Cover and bets on the site are play money; we never bet with anyone's wallet.

This only works on an exchange whose positions, prices and trading rights all live on-chain. The guard checks every rule in the same
transaction as the trade, so you don't have to trust our server with your account.

### What the guard can't do

Withdraw, deposit, open, add to or flip a position, trade outside your price limit, or stop you from taking the key back.

If our operator key were stolen, the thief could shrink positions that are already inside your call line and keep putting off the backstop. If
you allow cuts at any time, they could shrink any position.

Whoever holds the program's upgrade key can replace these rules, until that key is given up. The program hasn't been audited.

## How it would make money

The call that saves you is free: warnings about a real position never use up minutes. People pay for more time to talk.

| Plan | Price | Minutes to talk | For |
|---|---|---|---|
| Free | $0 | 20, once | Anyone with a position on Phoenix |
| Night shift | $9 a month | 60 a month | People who always have something open: updates every few hours, a daily briefing |
| Trading desk | $29 a month | 180 a month | Several wallets or several people on one line |

The other customer is an exchange or a wallet that wants its traders to survive the night. In our replay, the trader who picks up has $299 and an
open position at noon. The one nobody called has $59.

We take no fee on cuts, so nobody has to wonder why the phone rang. Today only the free plan exists. Nothing is on sale yet, and the site marks what
isn't built as planned.

## What's real and what's simulated

| Real | Simulated |
|---|---|
| Phoenix's own mainnet programs, downloaded and run locally | The $500 account |
| SOL's price, minute by minute, from Phoenix | The order book: one market maker, sized from Phoenix's live SOL book on December 7, 2026, quoting at each minute's price |
| Our guard program, the same bytes as in `program/` | The exact second of each event: the replay moves a minute at a time |
| The liquidation, with Phoenix's own instruction | |
| The 332 liquidated wallets: recount them with `data/count-liquidations.py` | |

A real book gets thinner in a crash, so real cuts and liquidations that night could have filled at worse prices.

## Run it

The site needs Node 22 and pnpm. Without any keys, the replay, the practice line and the account page all work.

```sh
cd web
pnpm install
pnpm dev          # http://localhost:3000
pnpm test
```

For real calls, copy `.env.example` to `.env.local` and fill it in, then run `pnpm watch` next to the site.

The program needs Rust and the Solana CLI. See [program/README.md](program/README.md).

## What's new and what isn't

Everything in this repository was written for this hackathon, starting on the morning of December 7, 2026, by one student with Claude Code as
the coding assistant. Nothing was carried over from an older project.

The first eight commits share a minute, 10:10 AM. That was when the repository was created: they are that morning's work, split by part. From
there on, the history is the work as it happened.

We learned how to call Phoenix from its MIT-licensed examples in
[rise-public](https://github.com/Ellipsis-Labs/rise-public), mainly `close-position-and-withdraw`. The guard's code is our own. The tests and
the replay use Phoenix's published `phoenix-rise-*` crates.

Also used: pinocchio, LiteSVM, Next.js, Solana Kit, World's and Jupiter's APIs for bets and odds, Twilio for calls, Claude for questions the built-in answers don't cover (directly or through OpenRouter), and the Kokoro
voice (Apache 2.0) for the recordings on the site.

## Layout

| Folder | What |
|---|---|
| `program/` | The guard, its tests, and the replay |
| `web/src/core/` | What the voice says and when the phone rings. No network, no clock |
| `web/src/server/` | Phoenix, Jupiter, Twilio, storage and the guard's client |
| `web/src/ui/` | The site |
| `data/` | That night's prices, and the script that counts the liquidations |
| `docs/` | The build spec and the design notes |

Not made by Phoenix. Not financial advice.
