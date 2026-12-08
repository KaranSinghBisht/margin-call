# Margin Call

Margin Call watches your perps on Phoenix, and your phone rings before you get liquidated. Press 1 to cut the position in half, 2 to close it, 3 to
hold. If you sleep through it, a program on Solana can still make the cut you chose in advance: our watcher asks it to while it runs, and
anyone else can ask too.

That program, the guard, is on mainnet, where it has [cut its first real position](https://explorer.solana.com/tx/9EkAo4yXZVm1pGnLSpNpppAfV2V3D3gfuEFeqrrHUDEt6Axz8qxLZwZnBMV4SYJD2R5mrWcfsAuFJhCgNQz9WqW), in a demonstration with our own money. It holds your account's trade-only key and can only make a position smaller.

You can also call it: "How am I doing?", "What if SOL drops to 50?", "What are the odds SOL goes up in the next hour?", "Close it."

| | Real money | Play money |
|---|---|---|
| Your phone rings before a liquidation | yes | yes |
| Cut, close or hold from the call | yes, once you switch on the guard | yes |
| Open a position | never | yes |
| Bets on World and Jupiter | it reads yours, and rings when one wins or moves 20 cents | place and sell them, on Jupiter's markets |

**Try it: https://margin-call.app** · Built for the Solana Perps and Prediction Markets hackathon, December 2026.

![The dashboard while it's on the phone: a SOL long is less than 5% from liquidation, and the call offers to cut it in half, close it or hold](docs/dashboard.png)

## For judges, in two minutes

No wallet, phone or sign-up needed. Open [the dashboard](https://margin-call.app/app), start with play money, press "Put $800 in SOL at 5×", and drag
"Crash the market" until the hill sinks under the dotted line. The page rings. Answer and press 1: the position is cut in half and the hill rises again.
Then ask it something: "Why could I get liquidated?"

To hear it on a real phone, connect one in the dashboard's Phone panel. On margin-call.app that takes a Solana wallet to sign with, and the calls use minutes that
all visitors share each day, so the page's own call is the sure way.

With a real account it takes four steps, all in the dashboard: sign in with your wallet, connect your phone, choose "My real Phoenix account"
under "Which account should it watch?", and switch the guard on. Once you're signed in, the guard's panel says so when the phone or its account is missing, because a guard that
no phone is watching only cuts if somebody else asks it to.

| We say | Check it here |
|---|---|
| The guard can only make a position smaller | It reads the position, sends a reduce-only order, and reads it again: [`cut.rs`](program/src/cut.rs). Up to 480 random and 1,000 corrupted cuts never grow or flip one: [`never_grows.rs`](program/tests/never_grows.rs) |
| The guard is on Solana mainnet | [`RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4`](https://solscan.io/account/RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4), since December 7, 2026. It's the file that [our checks](.github/workflows/check.yml) build and test: [compare them](program/README.md#on-mainnet) |
| It has cut a real position | On December 8, 2026, we pressed 1 on the phone and [this transaction](https://explorer.solana.com/tx/9EkAo4yXZVm1pGnLSpNpppAfV2V3D3gfuEFeqrrHUDEt6Axz8qxLZwZnBMV4SYJD2R5mrWcfsAuFJhCgNQz9WqW) took a small SOL long of our own from 0.37 to 0.18. It was a demonstration, not a rescue: the position was 43.66% from liquidation, and we had set its line to 50% and allowed cuts at any time, so that the phone would ring and the cut would go through. The backstop and the hold have only run in tests so far, against Phoenix's own programs. To see what the guard would do with any other account, run `cd web && pnpm install && pnpm rehearse <a Phoenix wallet with an open position>`. The signer of a recent [Phoenix transaction](https://solscan.io/account/EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih) often is one; if it says there are no open positions, try another. Nothing is signed or sent: [`rehearse.ts`](web/scripts/rehearse.ts) |
| If you sleep through the call, anyone can ask for the cut you chose | The backstop needs no key of ours: a stranger sends it in [`backstop.rs`](program/tests/backstop.rs), and two strangers can't both. So far only there, not on mainnet |
| A thief with our key can't withdraw, open or grow anything | The most they can take is your price limit, 1%, on a position that's in danger: [`attacks.rs`](program/tests/attacks.rs) and [`delegation.rs`](program/tests/delegation.rs), run against Phoenix's own mainnet programs. Phoenix refuses a withdrawal signed by our key or by a trade-only key: `neither_our_key_nor_the_trade_only_key_can_withdraw`. The site's break-in names the test behind each refusal |
| It rings real phones and understands speech | [`twilio.ts`](web/src/server/phone/twilio.ts) and the live voice in [`session.ts`](web/src/server/live/session.ts) |
| The AI can't invent a number or agree to a trade | Every number must be in your account: [`numberCheck.ts`](web/src/core/maths/numberCheck.ts). Its words go back through the same rules as yours, and it can't answer for you: [`reword.ts`](web/src/core/reword.ts) |
| Nothing said out loud can trade real money | The line can hear itself, so a spoken trade needs key 9, which no menu uses: `confirmation` in [`call.ts`](web/src/core/call.ts), tested under "real money" in [`call.test.ts`](web/src/core/call.test.ts) |
| Bets and odds are live | Read from World's API, [`reader.ts`](web/src/server/bets/world/reader.ts), and Jupiter's, [`jupiter.ts`](web/src/server/bets/jupiter.ts). World's country rules are in [`countries.ts`](web/src/server/bets/world/countries.ts). Cover is picked by [`cover.ts`](web/src/core/bets/cover.ts) |
| That night really happened | Phoenix's recorded prices and 332 liquidated wallets: [`count-liquidations.py`](data/count-liquidations.py) |

What isn't there yet: an audit, a locked program, and a rescue on mainnet. Until we give up the upgrade key, we can still change the guard's code.

## Why not just a stop-loss?

If you know the price at which you want out, set one. It's the better tool for that.

A stop-loss decides tonight's question days before. It sells at its price and tells you afterwards. Margin Call asks you at the moment, says where you
stand, and lets you halve, close or hold. Only if you don't answer does it act by itself.

On the night below, a stop at the price where our phone rings would have left you with $255, the same as pressing 2. Pressing 1 left $299 and half the
position still open, because SOL came back by noon. On another night it won't come back. That's why it asks.

## The night it's for

On the night of December 2 to 3, 2026, SOL fell from $71.25 to $62.41 while New York slept. Between 11 PM and noon, 332 wallets
were liquidated on Phoenix, and $2.4 million of positions were closed, across all its markets. By noon SOL was back at $68.47.

The front page replays that night for an account with $500, long 56 SOL at 8x:

| At 2:07 AM the phone rings, and you | At noon you have |
|---|---|
| press 1: cut it in half | $299, and 28 SOL still open |
| press 2: close it | $255 |
| press 3, or sleep through it: the program cuts half at 4:51 AM | $242, and 28 SOL still open |
| never had Margin Call: liquidated at 7:08 AM | $59 |

## How it works

1. **A watcher** reads your Phoenix positions from public data: every 15 seconds once one is within three times your line, and every minute until then. It never needs your private
   key. It's a small job that has to keep running. Ours is a Cloudflare Worker, and [margin-call.app/api/watch](https://margin-call.app/api/watch) says
   whether it's running now. While it isn't, a phone rings and we ask for the backstop only while its dashboard is open. The rest of the time somebody else has to ask.
   It looks at the one account each connected phone is set to, and it sees danger through Phoenix's public API: if that is down, nobody
   is rung and we send no backstop.
2. **The phone** rings when a position comes within 5% of liquidation, or the line you set. Up to three times, a minute apart.
   One phone gets at most 30 warning calls a day, plus 10 kept for when things get much worse.
3. **The guard**, a Solana program, holds the trade-only key of your Phoenix account. It reads the position and Phoenix's price
   on-chain, then sends one reduce-only order. If the position wouldn't end up smaller, the whole transaction fails.
4. **The backstop**: at 2% from liquidation, unless you said hold, anyone may ask the guard to make the cut you chose. It doesn't depend on
   our key. Our watcher asks too, while it runs. A hold lasts half an hour at most: the program counts 9,000 slots, and the server measures
   how fast Solana makes them before it sends one.
5. **Bets** come from World and from Jupiter's prediction API: anyone's positions and wins, World's "SOL up or down" markets for the next 5, 15 and 60
   minutes, and the "What price will SOL hit" markets that cover is taken from. World isn't available in some countries, the US and UK among them.
   There we leave it out: by location on the site, and by the number's country on the phone. We only read them, and never bet with anyone's wallet.
6. **Regular calls**: say "call me every two hours", or pick a time for a daily briefing. It tells you what your account gained or lost since the last call.
   Updates wait between 11 PM and 8 AM; a briefing comes at the time you picked. Both use the 20 free minutes each phone has and the minutes that everyone shares each day.
7. **Cover** is play money. While a position in danger rides, the voice offers a $10 bet that pays if the price keeps falling. In a pretend crash, bets live
   in the same pretend world: a level costs what Jupiter charges today for a fall of that size, and it pays when the pretend price gets there.

The call could work anywhere. The guard can't: it needs positions, prices and trading rights that all live on-chain. It checks every rule in the same
transaction as the trade, so you don't have to trust our server with your account.

### What the guard can't do

Withdraw, deposit, open, add to or flip a position, trade outside your price limit, or stop you from taking the key back.

If our operator key were stolen, the thief could shrink positions that are already inside your call line and keep putting off the backstop. If
you allow cuts at any time, they could shrink any position.

Whoever asks for the backstop may also be the one who trades against it, at a price up to your limit (1%) away from Phoenix's. That is the
most a cut can cost you, with our key or without it.

Switching the guard on replaces any other app that could trade your account. If you have several positions in one cross-margin account, whoever asks for
the backstop picks which one of those inside the act line is cut, so it could be a hedge.

Whoever holds the program's upgrade key can replace these rules, until that key is given up. The program hasn't been audited.

## How it would make money

The call that saves you is free: warnings about a real position never use up minutes. People pay for more time to talk.

| Plan | Price | Minutes to talk | For |
|---|---|---|---|
| Free | $0 | 20, once | Anyone with a position on Phoenix |
| Night shift | $9 a month | 60 a month | People who always have something open: the minutes for updates and a daily briefing come back every month |
| Trading desk | $29 a month | 240 a month | Several wallets or several people on one line |

The other customer is an exchange or a wallet that wants its traders to survive the night. In our replay, the trader who picks up has $299 and an
open position at noon. The one nobody called has $59.

We take no fee on cuts, so nobody has to wonder why the phone rang. Today only the free plan exists. Nothing is on sale yet, and the site marks what
isn't built as planned.

## What's real and what's simulated

| Real | Simulated |
|---|---|
| Phoenix's own mainnet programs, downloaded and run locally | The $500 account |
| SOL's price, minute by minute, from Phoenix | The order book: one market maker, sized by hand from Phoenix's live SOL book on December 7, 2026, quoting at each minute's price. We didn't keep those readings |
| Our guard program, the same bytes as in `program/` | The exact second of each event: the replay moves a minute at a time |
| The liquidation, with Phoenix's own instruction | The clock: 150 slots to a minute. Mainnet makes about 280 now, which doesn't change that night's figures |
| The 332 liquidated wallets: recount them with `data/count-liquidations.py` | |

A real book gets thinner in a crash. If nobody is quoting within your price limit (1%), the guard doesn't cut at all: the transaction fails and
the watcher goes back to ringing you. So read the replay's figures as the best case.

## Run it

The site needs Node 22 and pnpm. Without any keys, the replay, the practice line and the account page all work.

```sh
cd web
pnpm install
pnpm dev          # http://localhost:3000
pnpm test
```

For real calls, copy `.env.example` to `.env.local` and fill it in, then run `pnpm watch` next to the site. Or let Cloudflare's free plan do that
with [`watcher/`](watcher/worker.mjs), after putting your site's address into its `wrangler.jsonc`.

The program needs Rust and the Solana CLI. See [program/README.md](program/README.md).

## What's new and what isn't

Everything in this repository was written for this hackathon, starting on the morning of December 7, 2026, by one student with Claude Code.
Nothing was carried over from an older project.

That first morning, three Claude Code sessions worked side by side from one written contract, [docs/SPEC.md](docs/SPEC.md): one on the
program and the replay, one on the server and the phone line, one on the site. The repository was created at 10:10 AM, when their parts
first fit together. That is why the first eight commits share a minute and hold so much: they are that morning's work, split by part. From
there on, commits were made as parts were finished, sometimes two or three at once.

We learned how to call Phoenix from its MIT-licensed examples in
[rise-public](https://github.com/Ellipsis-Labs/rise-public), mainly `close-position-and-withdraw`. The guard's code is our own. The tests and
the replay use Phoenix's published `phoenix-rise-*` crates.

Also used: pinocchio, LiteSVM, Next.js and Solana Kit for the code. Phoenix's public API for accounts and prices, and World's and Jupiter's
APIs for bets and odds. Twilio for calls, with an ElevenLabs voice on live calls and Twilio's other voices (Amazon Polly unless you choose one) on the rest. Claude for questions the
built-in answers don't cover (directly or through OpenRouter). Upstash Redis for storage, Vercel for the site, a Cloudflare Worker for the
watcher, and optionally Google for signing in. The Kokoro voice (Apache 2.0) for the recordings on the site.

## Layout

| Folder | What |
|---|---|
| `program/` | The guard, its tests, and the replay |
| `web/src/core/` | What the voice says and when the phone rings. No network, no clock |
| `web/src/server/` | Phoenix, Jupiter, Twilio, storage and the guard's client |
| `web/src/ui/` | The site |
| `watcher/` | The watcher as a Cloudflare Worker, for when no computer should have to stay on |
| `data/` | That night's prices, and the script that counts the liquidations |
| `docs/` | The build spec and the design notes |

The code is free to use under the [MIT License](LICENSE). Not made by Phoenix, Jupiter or World. Not financial advice.
