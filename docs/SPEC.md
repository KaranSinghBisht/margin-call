# Margin Call — build spec

The contract that the program, the server and the site were built from on December 7, 2026, kept in step with the code since. The
[README](../README.md) says what the product does. This says how its parts fit together.

**One line:** it watches your perps on Phoenix, and your phone rings before you get liquidated. Press 1 to cut the position. You can also call it and ask
how you're doing.

Phoenix is an on-chain perps exchange on Solana (mainnet only). Every fact below about Phoenix comes from its docs or its
MIT-licensed SDK repo, https://github.com/Ellipsis-Labs/rise-public.

## Parts

| Folder | What |
|---|---|
| `program/` | On-chain guard program (Rust, pinocchio) and its tests against Phoenix's real mainnet binaries |
| `program/replay/` | Runs the Dec 3 night through the real programs and writes `web/src/replay/dec3.json` |
| `web/src/core/` | Pure TypeScript: account facts, spoken sentences, the call state machine, the watch state machine, bets and cover. No I/O |
| `web/src/server/` | Adapters: Phoenix API, Twilio, storage, model, guard client, World's and Jupiter's APIs, play accounts |
| `web/src/app/api/` | Route handlers |
| `web/src/app/` (pages), `web/src/ui/` | The site |
| `watcher/` | The schedule that makes the server look at every phone, as a Cloudflare Worker |

If the contract below has to change, change this file first.

## 1. The guard program

A Phoenix account has two keys: the owner, and one `position_authority` that can trade but can't deposit or withdraw. The
owner points `position_authority` at our guard PDA. The program can then sign Phoenix orders for that account, and it only
ever signs orders that shrink a position.

**Program ID:** `RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4`

**Guard PDA:** seeds `["guard", trader_account]`. Fixed layout, little-endian, 144 bytes:

| Offset | Size | Field | Meaning |
|---|---|---|---|
| 0 | 8 | magic | `MCGUARD1` |
| 8 | 32 | owner | Phoenix trader authority |
| 40 | 32 | trader_account | the Phoenix trader account this guards |
| 72 | 32 | operator | our service key; the owner can change it |
| 104 | 8 | actions | u64, goes up by one on every cut, hold or backstop |
| 112 | 8 | last_action_slot | u64 |
| 120 | 8 | hold_until_slot | u64 |
| 128 | 2 | call_line_bps | operator may cut once the position is this close to liquidation |
| 130 | 2 | act_line_bps | the backstop may run once it is this close |
| 132 | 2 | backstop_cut_bps | how much the backstop cuts; 0 = never, 5000 = half, 10000 = close |
| 134 | 2 | max_slippage_bps | worst price allowed, measured from Phoenix's mark price |
| 136 | 1 | flags | bit 0 `ANYTIME`: operator may also shrink when not in danger (the caller asked for it) |
| 137 | 1 | bump | |
| 138 | 6 | padding | zero |

**Distance** = `|mark − liquidation| × 10000 / mark`, rounded down, both read on-chain in the same transaction from Phoenix's Hawkeye view
program. Already liquidatable counts as 0. No liquidation price counts as "not in danger".

**Instructions:** 1-byte tag, then fixed little-endian fields.

| Tag | Name | Data | Signer | Rules |
|---|---|---|---|---|
| 0 | Arm | operator 32, call u16, act u16, backstop u16, slippage u16, flags u8 | owner (pays rent) | trader account is Phoenix-owned and its authority is the signer; `0 < act < call ≤ 5000`; `backstop ≤ 10000`; `10 ≤ slippage ≤ 500`; unknown flags rejected |
| 1 | Update | same as Arm | owner | same bounds |
| 2 | Cut | asset_id u32, cut_bps u16, expected_actions u64, agreed_lots i64, gti_count u8, atb_count u8 | operator | `1 ≤ cut_bps ≤ 10000`; `expected_actions == actions`; distance ≤ call line, or `ANYTIME`; the position is on the same side as `agreed_lots` and no larger |
| 3 | Hold | slots u32, expected_actions u64 | operator | `slots ≤ 9000`, which is about half an hour at 213 ms a slot; sets `hold_until_slot` |
| 4 | Backstop | asset_id u32, expected_actions u64, gti_count u8, atb_count u8 | anyone | `backstop_cut_bps > 0`; distance ≤ act line; `slot > hold_until_slot`; at least 25 slots since the last action |
| 5 | Disarm | none | owner | closes the PDA, rent back to the owner |

**Accounts, in this order** (S = signer, W = writable). Extra accounts are rejected.

| Instruction | Accounts |
|---|---|
| Arm | 0 owner (S, W) · 1 guard (W) · 2 trader_account · 3 System program |
| Update | 0 owner (S) · 1 guard (W) |
| Cut, Backstop | 0 caller (S; the operator for Cut) · 1 guard (W) · 2 trader_account (W) · 3 Phoenix program · 4 Hawkeye program · 5 Phoenix log authority · 6 global config (W) · 7 perp asset map (W) · 8 orderbook (W) · 9 spline collection (W) · then `gti_count` global trader index accounts (W) · then `atb_count` active trader buffer accounts (W) |
| Hold | 0 operator (S) · 1 guard (W) |
| Disarm | 0 owner (S, W) · 1 guard (W) |

To guard an account, the owner signs Arm and Phoenix's `DelegateTrader` with the guard PDA as the new position authority. That
replaces whatever key was there before.

**Every cut, whoever triggers it**

1. Reads the position and prices on-chain. Nothing about size, side or price is taken from the caller. `agreed_lots` can only stop a
   cut: it's the position that was read out on the phone, so a "yes" never applies to one that has grown or changed sides since.
2. Size = the position × cut_bps, rounded up to a whole lot, never more than the position. Side = the opposite of the position.
3. Sends one reduce-only, immediate-or-cancel market order with a limit price of mark ± max_slippage_bps.
4. Reads the position again: it must be smaller, and must not have flipped. Otherwise the whole transaction fails.
5. Updates `actions` and `last_action_slot`, and logs one 48-byte event with `sol_log_data` (a `Program data:` line, base64):

   | Offset | Size | Field |
   |---|---|---|
   | 0 | 8 | `MCEVENT1` |
   | 8 | 1 | tag: 2 Cut, 4 Backstop |
   | 9 | 3 | zero |
   | 12 | 4 | asset_id u32 |
   | 16 | 8 | lots before, i64, positive for a long and negative for a short |
   | 24 | 8 | lots after, i64 |
   | 32 | 4 | distance before in bps, u32; `0xFFFFFFFF` = no liquidation price |
   | 36 | 4 | distance after in bps, same |
   | 40 | 8 | `actions` after this cut |

The order may fill only partly. The cut still counts as long as the position got smaller, so read the size after from the event.

**Errors** are custom codes `0x4D430000 + n` ("MC"), so they can't be confused with Phoenix's: 1 BadInstruction, 2 WrongAccounts,
3 MissingSignature, 4 WrongProgram, 5 NotPhoenix, 6 NotTraderOwner, 7 BadGuard, 8 AlreadyArmed, 9 NotOwner, 10 NotOperator,
11 BadSettings, 12 StaleActions, 13 BadCut, 14 NotInDanger, 15 BackstopOff, 16 OnHold, 17 TooSoon, 18 HoldTooLong, 19 NoPosition,
20 BadView, 21 WrongMarket, 22 NotReduced, 23 Overflow, 24 PositionChanged. Anything else came from Phoenix, Hawkeye or the runtime.

**What a stolen operator key can do:** shrink a position that is already near liquidation (any position, if the owner set
`ANYTIME`), within the slippage limit, and keep the backstop on hold, 9,000 slots at a time. It can't open, flip, deposit, withdraw or
change settings.

**What anyone can do:** run the backstop once a position is inside the act line, and be the one who trades against it in the same
transaction. The slippage limit caps what that costs the owner.

**Size matters:** mainnet rent is about 0.005 SOL per KB, 0.16 SOL for this program. Target under 60 KB: no `format!`, no borsh, `opt-level = "s"` (measured smaller
than "z" here), fat LTO, one codegen unit, strip. Checked arithmetic everywhere.

## 2. The replay: the night of December 3

Real SOL mark prices from Phoenix, one per minute: `data/sol-mark-1m-dec2-dec4.json` (`time` ms, `markOpen/High/Low/Close`).
Night in New York (UTC−5): 11:00 PM Wed Dec 2 (about $71.25) → low $62.41 at 7:14 AM → about $70.8 at 5:30 PM Thu Dec 3.

The practice account is made up and says so. The market rules are SOL's mainnet rules (tick 100, 2 lot decimals, 25x max
leverage, maintenance 50% of initial margin, taker fee 3.5 bps). Every number comes from running Phoenix's real programs.

- $500 of USDC, long 56 SOL at 11:00 PM. Settings: call 5%, act 2%, backstop half, slippage 1%.
- Each minute plays its low and then its close, so a line that only the low crosses still counts.
- Branches, each run from the same start:
  - `none`: no guard. Runs until Phoenix says liquidatable, then performs the real liquidation if the SDK allows it.
  - `half`: Cut 5000 at the first minute inside the call line.
  - `close`: Cut 10000 at the same minute.
  - `hold`: Hold for 9000 slots at that minute, then the backstop when it's allowed. The replay counts 150 slots to a minute, so that is
    an hour here and about half an hour on today's mainnet. The backstop comes 164 minutes later either way.
  - `missed`: nobody picks up. The backstop runs at the act line.

```jsonc
// web/src/replay/dec3.json
{
  "meta": { "symbol": "SOL", "timeZone": "America/New_York", "stepMinutes": 5, "priceSource": "Phoenix mark candles, 1m",
            "programs": { "phoenix": "<sha256 of the binary>", "hawkeye": "…", "marginCall": "…" } },
  "account": { "collateralUsd": 500, "size": 56, "side": "long", "entryPrice": 71.25, "callLineBps": 500, "actLineBps": 200 },
  "steps": [ { "t": 1796270400000, "mark": 71.25 } ],           // one per 5 minutes, 11:00 PM → 6:00 PM
  "callAt": { "t": 0, "mark": 0, "distanceBps": 0 },              // exact minute the phone rings
  "branches": {
    "half": {
      "points": [ { "equityUsd": 0, "pnlUsd": 0, "size": 0, "liqPrice": 0, "distanceBps": 0, "open": true } ], // same length as steps
      "events": [ { "t": 0, "kind": "cut|hold|backstop|liquidated", "mark": 0, "sizeBefore": 0, "sizeAfter": 0,
                    "distanceBeforeBps": 0, "distanceAfterBps": 0, "feeUsd": 0, "computeUnits": 0, "logs": ["…"] } ]
    }
  }
}
```

`liqPrice`, `distanceBps`, `distanceBeforeBps` and `distanceAfterBps` are `null` when Phoenix gives no liquidation price, for example
after a close. `open` is `false` once the position is gone.

## 3. Facts and speech (`web/src/core`)

```ts
export interface PositionFacts {
  symbol: string; spoken: string; assetId: number; side: "long" | "short";
  size: number; entryPrice: number; markPrice: number; notionalUsd: number;
  pnlUsd: number; pnlPct: number | null; liquidationPrice: number | null;
  distancePct: number | null;            // % the price must move to reach liquidation
  fundingUsd: number | null; hasStopLoss: boolean;
}
export interface AccountFacts {
  source: "live" | "replay" | "play"; wallet: string; asOf: number;
  collateralUsd: number; equityUsd: number; pnlUsd: number; maintenanceUsd: number;
  positions: PositionFacts[];            // nearest to liquidation first
  // and, where they could be read: markets, bets, cover, odds, soon, pretendPct
}
export type Action =
  | { kind: "cut"; symbol: string; bps: number; agreed?: number }   // 5000 = half, 10000 = close
  | { kind: "hold"; minutes: number }                               // 30 at most: what 9,000 slots last
  | { kind: "add"; symbol: string; side: Side; size: number; price: number }   // play money only
  | { kind: "alert"; rule: AlertRule }                              // "call me when SOL hits 70"
  | { kind: "updates"; everyHours: number | null }                  // "call me every two hours"
  | { kind: "cover"; cover: Cover; usd: number };                   // a bet that pays if the price keeps falling; play money only
export interface CallState {
  mode: "ring" | "ask"; focus: string | null; pending: Action | null; turns: number; misses: number;
  // and what a call has to remember: the position it warns about, what its keys were offered for, whether a machine answered
}
export type Scope = "none" | "danger" | "anytime";
export interface TurnInput  { facts: AccountFacts; state: CallState; heard: string | null; digits: string | null; scope: Scope }
// and, optionally: each guard's own lines, and what the voice said last
export interface TurnOutput { say: string; state: CallState; action: Action | null; needsModel: boolean; end: boolean }
export function openCall(facts: AccountFacts, mode: CallState["mode"], focus?: string, scope?: Scope, callLinePct?: number): TurnOutput;
export function takeTurn(input: TurnInput): TurnOutput;         // pure, deterministic
export function afterAction(before: Pick<AccountFacts, "positions">, after: AccountFacts | null, action: Action, state: CallState, problem?: ActionProblem): TurnOutput;
```

These are the shapes in outline. Every field is in `web/src/core/types.ts`.

**How it speaks**

- Short, calm, plain. One or two sentences, then stop. No greetings beyond "It's Margin Call."
- The first sentence of a ring says what's wrong: "It's Margin Call. Your SOL long is 5 percent from liquidation."
- Then the choice: "Press 1 to cut it in half, 2 to close it, or 3 to hold."
- Money is rounded for the ear: "$355", "about $1,200". Prices keep what matters: "66 dollars 91".
- It never predicts prices or gives advice on what to choose.

**Rules**

- In a ring, keys 1, 2 and 3 act at once, because the sentence just said what they do.
- Anything spoken that would trade is read back first: "That sells 28 SOL at about 66.90. Press 1 or say yes to confirm."
- A spoken hold is read back too, because switchboards say "please hold". Key 3 holds at once.
- With play money, only a clear yes confirms. Silence, noise or "maybe" cancels and says nothing was changed.
- With real money, no word confirms, because the line can hear its own voice. The question ends "This is real money, so press 9 to confirm", and
  no menu uses 9.
- "Call me every two hours" sets up regular calls at once, from 1 to 12 hours apart, and "stop the updates" ends them. They say what the account
  gained or lost since the last one. Between 11 PM and 8 AM they wait, and they have their own daily limit, so they can't use up a warning.
- "No" doesn't reach the program. If the guard would still cut by itself, the voice says so and offers key 3.
- Whatever a machine could have said doesn't count as a person, so the watcher rings again.
- Intents handled without a model: how am I doing, profit or loss, price, distance to liquidation, entry, size, funding, what
  if the price goes to X, cut or close, hold, repeat, help, goodbye. Anything else sets `needsModel`.
- The model only ever answers questions. It can't return an action. Every number in its answer must already be in the facts;
  otherwise the answer is thrown away and a plain fallback is spoken.

## 4. The phone line

- **It rings you:** the watcher finds a position inside the call line and places the call.
- **You ring it:** the incoming call is rejected before it's answered, so it costs the caller nothing, and the service calls
  the registered number straight back. Caller ID can be faked, so an incoming call never opens an account by itself.
- **The ordinary voice:** Twilio `<Gather input="dtmf speech">` with webhooks. No media streams, so it runs on ordinary serverless
  functions and on a Twilio trial. Trial limits: webhooks must answer within 5 seconds, 10 minutes a call, 10 hops.
- **The live voice** (`LIVE_VOICE`, optional): Twilio's ConversationRelay over a WebSocket, with an ElevenLabs voice, in
  `web/src/server/live/`. It answers faster. The same call code decides what is said, and if the connection
  fails the ordinary voice takes over.
- Every webhook checks `X-Twilio-Signature`. Call state travels in a signed, expiring token, not in the URL as plain text.
- One action per call leg is enforced on-chain by `expected_actions`, so a retried webhook can't cut twice.
- If the position has grown or changed sides since the keys were offered or the trade was read back, the line reads it back again.

**Watch states, per line:** quiet → ringing → answered (acted, held) or missed → ring again after 60 seconds, three tries → the
backstop, if the position reaches the act line. The backstop waits a moment for someone on the phone, but only if that call is about
the same trader account. If the guard refuses the backstop, the watcher looks again and rings if the danger is still there. After a held or finished call, stay quiet about that trader account for 30
minutes unless its distance falls by another third. Each account has its own quiet period, so news about one never moves another's.

**Machines:** only a key or words that no machine says count as a person. Voicemail gets the warning as a message. Call screeners, like
the one on iPhones, are told what the call is about, and the line waits about a minute to be put through.

## 5. Bets, cover and play money

- **Bets** are read from World's API and from Jupiter's prediction API: a wallet's positions and wins, and the odds. Nothing is ever
  signed or bet with anyone's wallet. The watcher rings when a bet wins or its price moves 20 cents. World isn't offered in some
  countries, and there it's left out: by location on the site, by the number's country on the phone.
- **Cover** is a $10 bet on one of Jupiter's "what price will SOL hit" markets that pays if the price keeps falling. The voice offers it
  after a hold. Play money only.
- **Play money:** every visitor gets $1,000 at live prices to open positions with, and $200 for bets. A slider crashes the market for
  that visitor alone, so the phone can be heard without waiting for a real crash.
- **Regular calls and alerts** ("call me every two hours", "call me when SOL hits 70", a daily briefing) use the free minutes each
  phone has. A warning about real money never does.

## 6. Privacy and safety

- Phone numbers are stored encrypted (AES-256-GCM, key in the environment) and never logged, shown in full or put on-chain.
- Secrets live only in environment variables. `.env.example` lists the names.
- Error messages to callers and browsers never include internals.
- No `console.log` in committed code. Files aim for 400 lines or fewer and functions for under 50; the longest file is about 420.
