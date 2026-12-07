//! Random cuts and random garbage against the real Phoenix. Whatever happens, a position may only move towards zero.

mod common;

use common::{Desk, deep_book, event};
use margin_call_sim::guard::{self, ANYTIME, Settings};
use margin_call_sim::{BTC, SOL};
use solana_instruction::{AccountMeta, Instruction};
use solana_pubkey::Pubkey;

/// xorshift64*, so a failure can be replayed from its seed.
struct Random(u64);

impl Random {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    /// A number from `low` to `high`, both included.
    fn between(&mut self, low: u64, high: u64) -> u64 {
        low + (self.next() >> 8) % (high - low + 1)
    }

    fn pick<T: Copy>(&mut self, items: &[T]) -> T {
        items[self.between(0, items.len() as u64 - 1) as usize]
    }
}

/// An armed account with a random long or short, where the operator may cut at any time.
fn random_position(random: &mut Random) -> Desk {
    let mut desk = Desk::new();
    desk.settings.flags = ANYTIME;
    desk.arm_and_delegate();
    let lots = random.between(1, 5_600) as i64;
    desk.open(SOL, if random.next() % 2 == 0 { lots } else { -lots });
    desk
}

fn shake_the_market(random: &mut Random, desk: &mut Desk) {
    let price = random.between(6_800, 7_450) as f64 / 100.0;
    desk.x.set_mark(SOL, price).expect("price moves");
    let book = deep_book()
        .spread_bps(random.pick(&[2, 20, 60, 120, 400]))
        .base_lots_per_tick(random.pick(&[1, 5, 40, 500]));
    desk.x.ctx.set_spline_liquidity(SOL, book).expect("the book changes");
}

#[track_caller]
fn only_towards_zero(before: i64, after: i64, what: &str) {
    let same_side = after == 0 || after.signum() == before.signum();
    assert!(same_side && after.abs() <= before.abs(), "{what}: {before} -> {after}");
}

#[test]
fn no_cut_ever_grows_or_flips_a_position() {
    let (mut full, mut partial, mut refused) = (0, 0, 0);
    for seed in 1..=60 {
        let mut random = Random(seed);
        let mut desk = random_position(&mut random);
        for _ in 0..8 {
            shake_the_market(&mut random, &mut desk);
            let max_slippage_bps = random.pick(&[10, 50, 100, 500]);
            let settings = Settings { max_slippage_bps, ..desk.settings };
            desk.update(settings).expect("the owner changes the limit");
            desk.x.warp(30).expect("time passes");

            let (before, actions) = (desk.lots(SOL), desk.guard().actions);
            if before == 0 {
                break;
            }
            let cut_bps = random.pick(&[1, 100, 2_500, 5_000, 9_999, 10_000]);
            let sent = desk.cut(cut_bps, actions);
            let after = desk.lots(SOL);
            if sent.is_err() {
                assert_eq!((after, desk.guard().actions), (before, actions), "a refused cut changes nothing");
                refused += 1;
                continue;
            }
            only_towards_zero(before, after, "cut");
            let wanted = (before.abs() * i64::from(cut_bps) + 9_999) / 10_000;
            let filled = before.abs() - after.abs();
            assert!((1..=wanted).contains(&filled), "asked for {wanted}, filled {filled}");
            assert_eq!((event(&sent).lots_before, event(&sent).lots_after), (before, after));
            assert_eq!(desk.guard().actions, actions + 1);
            if filled == wanted { full += 1 } else { partial += 1 }
        }
    }
    println!("{full} filled, {partial} filled in part, {refused} refused");
    assert!(full > 100 && partial > 20 && refused > 20, "every outcome must be covered");
}

/// Changes one to three random things about a valid instruction: its data, its accounts, or their flags.
fn corrupt(random: &mut Random, ix: &mut Instruction, known: &[Pubkey]) {
    for _ in 0..random.between(1, 3) {
        let account = random.between(0, ix.accounts.len() as u64 - 1) as usize;
        match random.between(0, 5) {
            0 | 1 => {
                let byte = random.between(0, ix.data.len() as u64 - 1) as usize;
                ix.data[byte] = random.pick(&[0, 1, 2, 4, 100, 255]);
            }
            2 => ix.accounts[account].pubkey = random.pick(known),
            3 => {
                let other = random.between(0, ix.accounts.len() as u64 - 1) as usize;
                ix.accounts.swap(account, other);
            }
            4 => ix.accounts[account].is_writable = !ix.accounts[account].is_writable,
            _ => ix.accounts.push(AccountMeta::new(random.pick(known), false)),
        }
    }
}

#[test]
fn corrupted_instructions_never_grow_or_flip_a_position() {
    let (mut passed, mut refused) = (0, 0);
    for seed in 1..=25 {
        let mut random = Random(seed);
        let mut desk = random_position(&mut random);
        let (sol, btc) = (desk.phoenix(SOL), desk.phoenix(BTC));
        let (stranger, account) = (desk.stranger(), desk.account());
        let known = [
            desk.owner(), desk.operator, stranger, account, guard::guard_address(&account),
            guard::GUARD_PROGRAM, guard::SYSTEM_PROGRAM, sol.global_config, sol.perp_asset_map,
            sol.orderbook, sol.splines, sol.global_trader_index[0], sol.active_trader_buffer[0],
            btc.orderbook, btc.splines,
        ];
        for _ in 0..40 {
            let (before, actions) = (desk.lots(SOL), desk.guard().actions);
            if before == 0 {
                break;
            }
            let mut ix = guard::cut(desk.operator, account, &sol, random.pick(&[1, 50, 500]), actions, before);
            corrupt(&mut random, &mut ix, &known);
            // Signatures can't be forged, so only the operator's survives.
            for meta in &mut ix.accounts {
                meta.is_signer = meta.pubkey == desk.operator;
            }
            let sent = desk.x.send(vec![ix], "operator");
            only_towards_zero(before, desk.lots(SOL), "corrupted cut");
            assert_eq!(desk.lots(BTC), 0, "and nothing opens anywhere else");
            if sent.is_ok() { passed += 1 } else { refused += 1 }
        }
    }
    println!("{passed} still valid, {refused} refused");
    assert!(passed > 20 && refused > 200, "both outcomes must be covered");
}
