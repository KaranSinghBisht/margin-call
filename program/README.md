# The guard

A Solana program that can make a Phoenix position smaller and nothing else. Program ID: `RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4`.

The owner of a Phoenix account gives the guard the account's one trade-only key (`position_authority`). That key can't deposit or withdraw.
Instructions, account layouts and error codes are in [docs/SPEC.md](../docs/SPEC.md).

| Instruction | Who | When |
|---|---|---|
| Arm, Update, Disarm | the owner | any time |
| Cut | our operator key | inside the call line (5%), or any time if the owner allows it |
| Hold | our operator key | puts the backstop off for up to 9,000 slots: about half an hour at the 213 ms a slot takes in December 2026 |
| Backstop | anyone | inside the act line (2%), not on hold, at least 25 slots after the last action |

Every Cut and Backstop reads the position, sends a reduce-only order with a price limit, and reads the position again. If it isn't smaller, or
has changed sides, the transaction fails. A cut takes about 160,000 compute units in the tests and took 268,210 in
the one real cut. Simulated on real accounts with `pnpm rehearse`, it took 250,000 to 700,000, and 1.1 million with 97 positions open.

## Build and test

Needs [Rust](https://rustup.rs) and the [Solana CLI](https://docs.anza.xyz/cli/install) 3.1 or later. `rust-toolchain.toml` picks the compiler.

```sh
cargo build-sbf                        # first: the tests load the built program
cargo test                             # 83 tests
cargo run -p margin-call-replay        # writes ../web/src/replay/dec3.json
```

The tests run against Phoenix's real mainnet programs inside LiteSVM. The test kit downloads them once a day. The first build compiles a few
hundred crates; add `-j 2` to keep the computer usable.

## The replay

`replay/` opens the practice account at 11 PM, moves the price one minute at a time along Phoenix's recorded mark price, and branches at the
moment the phone rings. Each branch runs the real guard or Phoenix's real liquidation instruction.

The order book is simulated: one market maker, quotes one tick from the middle, deep enough that 56 SOL fills about 0.02% away. We set that
by hand from five readings of Phoenix's live SOL book on December 7, 2026, and didn't keep them. A book in a crash would be thinner, and
beyond the owner's price limit the guard doesn't cut at all, so the replay is the best case.

The replay's clock counts 150 slots to a minute. Mainnet makes about 280 now, which shortens a 9,000-slot hold from an hour to half an
hour but doesn't change that night: its backstop comes 164 minutes after the hold.

`dec3.json` records the hashes of the three programs that produced it. Our checks don't run the replay again, because Phoenix's programs
are downloaded fresh each day and an upgrade of theirs would change its figures.

## On mainnet

`RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4`, deployed on December 7, 2026 in
[this transaction](https://solscan.io/tx/4SpdLWFhFALxSDrNuuoYJpQhc1k3cBhvpvza7ke6wfkpvnS1wGWuJLVuEaXdG8JJkBFbLy67SUBGgC38htqbe2UZ).
To check that it's this code, compare it with the hash that the program job in GitHub Actions prints after its build:

```sh
solana program dump RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4 onchain.so --url mainnet-beta
shasum -a 256 onchain.so      # 40bc56f321157724c146c9c71be45ecbaf8b05f14bac45d3c3e3c83da05239ea
```

It cut its first real position on December 8, 2026, at 05:45:55 UTC, after a phone call: [this transaction](https://explorer.solana.com/tx/9EkAo4yXZVm1pGnLSpNpppAfV2V3D3gfuEFeqrrHUDEt6Axz8qxLZwZnBMV4SYJD2R5mrWcfsAuFJhCgNQz9WqW). A SOL long of our own went from 37 lots to 18, and
from 43.66% to 91.89% away from liquidation, in 268,210 compute units. It was a demonstration: we had set the call line to 50% and allowed cuts at any time (`ANYTIME`), so that a
healthy position would ring and could be cut. No Backstop and no Hold has been sent on mainnet yet.

It's 31,352 bytes, and its rent of 0.16 SOL comes back if the program is closed. Closing is final: the same program ID can't be used again.

If the operator key is ever replaced, owners should disarm and arm again. Update changes the key but keeps a running hold, which can last up to
9,000 slots.

Before closing it, every owner should disarm their guard. Whoever holds the upgrade authority can change what the program does, so keep that
key offline or give it up with `solana program set-upgrade-authority --final`. After that the program can't be closed either.
