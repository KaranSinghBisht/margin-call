# Margin Call

Margin Call watches your perps on Phoenix, and your phone rings before you get liquidated. Press 1 to cut the position in
half, 2 to close it, 3 to hold. If you sleep through it, a program on Solana makes the cut you chose in advance.

You can also call it: "How am I doing?", "What if SOL drops to 60?", "Close it."

It knows your bets on prediction markets too, through Jupiter. It rings when one wins or moves 20 cents, answers "What are the odds
SOL hits 80?" with what the markets charge, and while a position rides it offers cover: a bet that pays if the price keeps going the
wrong way, near your liquidation price. If you like, it also calls every morning with a briefing.

Built for the Solana Perps and Prediction Markets hackathon, December 2026.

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

1. **A watcher** reads your Phoenix positions from public data every 15 seconds. It never needs your private key. It's a script that has to
   keep running: if it stops, no phone rings, and somebody else has to ask for the backstop.
2. **The phone** rings when a position comes within 5% of liquidation, or the line you set. Up to three times, a minute apart.
   One phone gets at most 30 warning calls a day, plus 10 kept for when things get much worse.
3. **The guard**, a Solana program, holds the trade-only key of your Phoenix account. It reads the position and Phoenix's price
   on-chain, then sends one reduce-only order. If the position wouldn't end up smaller, the whole transaction fails.
4. **The backstop**: at 2% from liquidation, unless you said hold, anyone may ask the guard to make the cut you chose. It doesn't depend on
   our key. Our watcher asks too.
5. **Bets** come from Jupiter's prediction API: anyone's positions, and the "What price will SOL hit" markets that cover and the odds
   are taken from. We only read them. Cover and bets on the site are play money; we never bet with anyone's wallet.

This only works on an exchange whose positions, prices and trading rights all live on-chain. The guard checks every rule in the same
transaction as the trade, so you don't have to trust our server with your account.

### What the guard can't do

Withdraw, deposit, open, add to or flip a position, trade outside your price limit, or stop you from taking the key back.

If our operator key were stolen, the thief could shrink positions that are already inside your call line and keep putting off the backstop. If
you allow cuts at any time, they could shrink any position.

Whoever holds the program's upgrade key can replace these rules, until that key is given up. The program hasn't been audited.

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

Everything in this repository was written for this hackathon, starting on December 7, 2026, with Claude Code as the coding assistant.

We learned how to call Phoenix from its MIT-licensed examples in
[rise-public](https://github.com/Ellipsis-Labs/rise-public), mainly `close-position-and-withdraw`. The guard's code is our own. The tests and
the replay use Phoenix's published `phoenix-rise-*` crates.

Also used: pinocchio, LiteSVM, Next.js, Solana Kit, Jupiter's prediction API for bets and odds, Twilio for calls, Claude for questions the built-in answers don't cover (directly or through OpenRouter), and the Kokoro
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
