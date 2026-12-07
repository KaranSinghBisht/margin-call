//! Arm, Update and Disarm: only the owner of a Phoenix trader account controls its guard.

mod common;

use common::{Desk, passes, rejected};
use margin_call_guard::error::GuardError;
use margin_call_sim::exchange::{trader_account, wallet};
use margin_call_sim::guard::{self, ANYTIME, GUARD_PROGRAM, Settings, guard_address};
use solana_instruction::{AccountMeta, Instruction, error::InstructionError};
use solana_pubkey::Pubkey;

const RENT_SYSVAR: Pubkey = solana_pubkey::pubkey!("SysvarRent111111111111111111111111111111111");
const GUARD_RENT: u64 = (128 + 144) * 6_960;
/// The least Solana lets anyone leave in an account, so the least a stranger can send to the guard's address.
const EMPTY_ACCOUNT_RENT: u64 = 128 * 6_960;

fn arm(desk: &mut Desk, settings: &Settings) -> common::Sent {
    let ix = guard::arm(desk.owner(), desk.account(), settings);
    let seed = desk.trader.seed.clone();
    desk.x.send(vec![ix], &seed)
}

#[test]
fn arm_creates_a_rent_exempt_guard_with_the_owners_settings() {
    let mut desk = Desk::new();
    let settings = Settings { flags: ANYTIME, ..desk.settings };
    let sent = passes(arm(&mut desk, &settings));
    println!("Arm: {} compute units", sent.metadata.compute_units_consumed);

    let guard = desk.guard();
    assert_eq!((guard.owner, guard.trader_account), (desk.owner(), desk.account()));
    assert_eq!(guard.settings, settings);
    assert_eq!((guard.actions, guard.last_action_slot, guard.hold_until_slot), (0, 0, 0));
    let account = desk.x.ctx.svm.get_account(&guard_address(&desk.account())).expect("guard");
    assert_eq!((account.lamports, account.data.len()), (GUARD_RENT, 144));
}

/// Solana has been lowering its rent, and changed how it writes the price down.
#[test]
fn arm_pays_the_rent_solana_asks_for() {
    let with_rent = |price: u64, threshold: f64| {
        let mut desk = Desk::new();
        let mut rent = desk.x.ctx.svm.get_account(&RENT_SYSVAR).expect("rent sysvar");
        rent.data = [&price.to_le_bytes()[..], &threshold.to_le_bytes(), &[50]].concat();
        desk.x.ctx.svm.set_account(RENT_SYSVAR, rent).expect("rent changes");
        desk
    };
    // The old way, then what mainnet had on December 7, 2026. The totals are what its RPC asks for 144 bytes.
    for (price, threshold, expected) in [(3_480, 2.0, 1_893_120), (5_080, 1.0, 1_381_760)] {
        let mut desk = with_rent(price, threshold);
        let settings = desk.settings;
        passes(arm(&mut desk, &settings));
        assert_eq!(desk.x.ctx.svm.get_balance(&guard_address(&desk.account())), Some(expected));
    }
    let mut desk = with_rent(3_480, 3.0);
    let settings = desk.settings;
    let error = arm(&mut desk, &settings).expect_err("better to refuse than to guess the rent");
    assert_eq!(error.parsed.map(|parsed| parsed.error), Some(InstructionError::UnsupportedSysvar));
}

#[test]
fn arm_works_at_an_address_someone_already_sent_lamports_to() {
    for lamports in [EMPTY_ACCOUNT_RENT, GUARD_RENT, GUARD_RENT + 5] {
        let mut desk = Desk::new();
        let address = guard_address(&desk.account());
        desk.x.ctx.svm.airdrop(&address, lamports).expect("a stranger can fund any address");
        let settings = desk.settings;
        passes(arm(&mut desk, &settings));
        assert_eq!(desk.guard().settings, settings);
        let held = desk.x.ctx.svm.get_balance(&address);
        assert_eq!(held, Some(lamports.max(GUARD_RENT)), "only the missing rent is topped up");
    }
}

#[test]
fn arm_is_refused_twice() {
    let mut desk = Desk::new();
    let settings = desk.settings;
    passes(arm(&mut desk, &settings));
    rejected(arm(&mut desk, &settings), GuardError::AlreadyArmed);
}

#[test]
fn nobody_can_arm_an_account_they_dont_own() {
    let mut desk = Desk::new();
    let attacker = desk.x.add_trader("attacker", 500).expect("attacker registers");
    let settings = Settings::new(wallet(&attacker).expect("wallet"));
    let ix = guard::arm(wallet(&attacker).expect("wallet"), desk.account(), &settings);
    rejected(desk.x.send(vec![ix], &attacker.seed), GuardError::NotTraderOwner);
    assert!(desk.x.guard(&desk.trader).expect("read").is_none());
}

#[test]
fn arm_is_refused_for_an_account_phoenix_doesnt_own() {
    let mut desk = Desk::new();
    let owner = desk.owner();
    // A byte-for-byte copy of the owner's real trader account, at an address someone else's program controls.
    let mut copy = desk.x.ctx.svm.get_account(&desk.account()).expect("trader account");
    let fake = Pubkey::new_unique();
    copy.owner = Pubkey::new_unique();
    desk.x.ctx.svm.set_account(fake, copy).expect("account set");
    let ix = guard::arm(owner, fake, &desk.settings);
    rejected(desk.x.send(vec![ix], &desk.trader.seed.clone()), GuardError::NotPhoenix);
    // Phoenix's own accounts that aren't trader accounts don't pass either.
    let ix = guard::arm(owner, desk.phoenix("SOL").orderbook, &desk.settings);
    rejected(desk.x.send(vec![ix], &desk.trader.seed.clone()), GuardError::NotTraderOwner);
}

#[test]
fn arm_is_refused_for_a_phoenix_account_that_only_looks_like_a_trader() {
    let mut desk = Desk::new();
    let real = desk.x.ctx.svm.get_account(&desk.account()).expect("trader account");
    // Both are Phoenix's and hold the owner's key in the right place, but one is another kind of account and the other
    // is cut short.
    let mut other_kind = real.clone();
    other_kind.data[0] ^= 1;
    let mut too_short = real;
    too_short.data.truncate(223);
    for account in [other_kind, too_short] {
        let fake = Pubkey::new_unique();
        desk.x.ctx.svm.set_account(fake, account).expect("account set");
        let ix = guard::arm(desk.owner(), fake, &desk.settings);
        rejected(desk.x.send(vec![ix], &desk.trader.seed.clone()), GuardError::NotTraderOwner);
    }
}

#[test]
fn arm_is_refused_with_the_wrong_accounts() {
    let mut desk = Desk::new();
    let seed = desk.trader.seed.clone();
    let good = guard::arm(desk.owner(), desk.account(), &desk.settings);

    let mut wrong_guard = good.clone();
    wrong_guard.accounts[1] = AccountMeta::new(Pubkey::new_unique(), false);
    rejected(desk.x.send(vec![wrong_guard], &seed), GuardError::BadGuard);

    let mut wrong_system = good.clone();
    wrong_system.accounts[3] = AccountMeta::new_readonly(GUARD_PROGRAM, false);
    rejected(desk.x.send(vec![wrong_system], &seed), GuardError::WrongProgram);

    let mut extra = good.clone();
    extra.accounts.push(AccountMeta::new_readonly(Pubkey::new_unique(), false));
    rejected(desk.x.send(vec![extra], &seed), GuardError::WrongAccounts);

    let mut unsigned = good;
    unsigned.accounts[0].is_signer = false;
    let stranger = desk.stranger();
    unsigned.accounts.retain(|meta| meta.pubkey != stranger);
    rejected(desk.x.send(vec![unsigned], "stranger"), GuardError::MissingSignature);
}

#[test]
fn arm_and_update_keep_settings_inside_the_bounds() {
    let mut desk = Desk::new();
    let good = desk.settings;
    let refused = [
        Settings { act_line_bps: 0, ..good },
        Settings { act_line_bps: 500, ..good },
        Settings { call_line_bps: 5_001, ..good },
        Settings { backstop_cut_bps: 10_001, ..good },
        Settings { max_slippage_bps: 9, ..good },
        Settings { max_slippage_bps: 501, ..good },
        Settings { flags: 2, ..good },
    ];
    for settings in &refused {
        rejected(arm(&mut desk, settings), GuardError::BadSettings);
    }
    passes(arm(&mut desk, &good));
    for settings in refused {
        rejected(desk.update(settings), GuardError::BadSettings);
        assert_eq!(desk.guard().settings, good);
    }
    let widest = Settings { call_line_bps: 5_000, act_line_bps: 4_999, max_slippage_bps: 500, ..good };
    passes(desk.update(widest));
    assert_eq!(desk.guard().settings, widest);
}

#[test]
fn update_changes_settings_and_nothing_else() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    passes(desk.hold(100, 0));
    let before = desk.guard();
    let settings = Settings {
        operator: Pubkey::new_unique(),
        call_line_bps: 800,
        act_line_bps: 300,
        backstop_cut_bps: 10_000,
        max_slippage_bps: 50,
        flags: ANYTIME,
    };
    passes(desk.update(settings));
    let after = desk.guard();
    assert_eq!(after.settings, settings);
    assert_eq!(
        (after.owner, after.trader_account, after.actions, after.last_action_slot, after.hold_until_slot),
        (before.owner, before.trader_account, before.actions, before.last_action_slot, before.hold_until_slot)
    );
}

#[test]
fn only_the_owner_can_update_or_disarm() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    let (account, settings) = (desk.account(), Settings { backstop_cut_bps: 0, ..desk.settings });
    let stranger = desk.stranger();
    for (seed, key) in [("operator", desk.operator), ("stranger", stranger)] {
        rejected(desk.x.send(vec![guard::update(key, account, &settings)], seed), GuardError::NotOwner);
        rejected(desk.x.send(vec![guard::disarm(key, account)], seed), GuardError::NotOwner);
    }
    let mut unsigned = guard::disarm(desk.owner(), account);
    unsigned.accounts[0].is_signer = false;
    rejected(desk.x.send(vec![unsigned], "stranger"), GuardError::MissingSignature);
    assert_eq!(desk.guard().settings, desk.settings);
}

#[test]
fn disarm_closes_the_guard_and_returns_its_rent() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    let (owner, account) = (desk.owner(), desk.account());
    let before = desk.x.ctx.svm.get_balance(&owner).unwrap_or(0);
    let sent = passes(desk.x.send(vec![guard::disarm(owner, account)], &desk.trader.seed.clone()));
    let after = desk.x.ctx.svm.get_balance(&owner).unwrap_or(0);
    assert_eq!(after + sent.metadata.fee, before + GUARD_RENT, "the owner gets the rent back");
    let gone = desk.x.ctx.svm.get_account(&guard_address(&account));
    assert!(gone.is_none_or(|account| account.lamports == 0 && account.data.is_empty()));

    // The owner can come back later with a fresh guard.
    let settings = desk.settings;
    passes(arm(&mut desk, &settings));
    assert_eq!(desk.guard().actions, 0);
}

#[test]
fn malformed_instructions_are_refused() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    let (owner, seed) = (desk.owner(), desk.trader.seed.clone());
    let accounts = vec![
        AccountMeta::new(owner, true),
        AccountMeta::new(guard_address(&desk.account()), false),
    ];
    let long_disarm = vec![5, 0];
    let mut short_update = guard::update(owner, desk.account(), &desk.settings).data;
    short_update.pop();
    for data in [vec![], vec![6], vec![255], long_disarm, short_update] {
        let ix = Instruction { program_id: GUARD_PROGRAM, accounts: accounts.clone(), data };
        rejected(desk.x.send(vec![ix], &seed), GuardError::BadInstruction);
    }
    assert_eq!(trader_account(&desk.trader).expect("account"), desk.guard().trader_account);
}
