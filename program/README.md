# The guard

A Solana program that can make a Phoenix position smaller and nothing else. Program ID: `RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4`.

The owner of a Phoenix account gives the guard the account's one trade-only key (`position_authority`). That key can't deposit or withdraw.
Instructions, account layouts and error codes are in [docs/SPEC.md](../docs/SPEC.md).

| Instruction | Who | When |
|---|---|---|
| Arm, Update, Disarm | the owner | any time |
| Cut | our operator key | inside the call line (5%), or any time if the owner allows it |
| Hold | our operator key | puts the backstop off for up to 9,000 slots, about an hour |
| Backstop | anyone | inside the act line (2%), not on hold, at least 25 slots after the last action |

Every Cut and Backstop reads the position, sends a reduce-only order with a price limit, and reads the position again. If it isn't smaller, or
has changed sides, the transaction fails. A cut takes about 160,000 compute units.

## Build and test

Needs [Rust](https://rustup.rs) and the [Solana CLI](https://docs.anza.xyz/cli/install) 3.1 or later. `rust-toolchain.toml` picks the compiler.

```sh
cargo build-sbf                        # first: the tests load the built program
cargo test                             # 78 tests
cargo run -p margin-call-replay        # writes ../web/src/replay/dec3.json
```

The tests run against Phoenix's real mainnet programs inside LiteSVM. The test kit downloads them once a day. The first build compiles a few
hundred crates; add `-j 2` to keep the computer usable.

## The replay

`replay/` opens the practice account at 11 PM, moves the price one minute at a time along Phoenix's recorded mark price, and branches at the
moment the phone rings. Each branch runs the real guard or Phoenix's real liquidation instruction.

The order book is simulated: one market maker, quotes one tick from the middle, deep enough that 56 SOL fills about 0.02% away. That matches
five snapshots of Phoenix's live SOL book on December 7, 2026. A book in a crash would be thinner. `dec3.json` records the hashes of the
three programs that produced it.

## Putting it on mainnet

Not done yet. The program is 31,200 bytes, so rent is about 0.16 SOL, which comes back if the program is closed. Closing is final: the same
program ID can't be used again.

```sh
solana program deploy target/deploy/margin_call_guard.so --program-id keys/<program keypair>.json --url mainnet-beta
solana program dump RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4 onchain.so --url mainnet-beta
shasum -a 256 onchain.so target/deploy/margin_call_guard.so      # compare; a dump can end in extra zero bytes
solana program close RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4 --url mainnet-beta
```

If the operator key is ever replaced, owners should disarm and arm again. Update changes the key but keeps a running hold, which can last up to
an hour.

Before closing it, every owner should disarm their guard. Whoever holds the upgrade authority can change what the program does, so keep that
key offline or give it up with `solana program set-upgrade-authority --final`. After that the program can't be closed either.
