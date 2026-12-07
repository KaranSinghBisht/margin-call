//! Attempts to misuse Cut and Backstop. Each one must fail and leave the position alone.

mod common;

use common::{Desk, LOTS, describe, passes, rejected};
use margin_call_guard::error::GuardError;
use margin_call_sim::exchange::{trader_account, wallet};
use margin_call_sim::guard::{self, ANYTIME, GUARD_PROGRAM, SYSTEM_PROGRAM, Settings, guard_address};
use margin_call_sim::{BTC, SOL};
use phoenix_rise_ix::types::Side;
use solana_instruction::{AccountMeta, Instruction};
use solana_pubkey::Pubkey;

// Account positions in a Cut or Backstop, from the spec.
const GUARD: usize = 1;
const TRADER: usize = 2;
const PHOENIX: usize = 3;
const HAWKEYE: usize = 4;
const LOG_AUTHORITY: usize = 5;
const GLOBAL_CONFIG: usize = 6;
const PERP_ASSET_MAP: usize = 7;
const ORDERBOOK: usize = 8;
const SPLINES: usize = 9;
const TRADER_INDEX: usize = 10;
const TRADER_BUFFER: usize = 11;

/// A long well inside both lines, so only the attack itself can make a cut fail.
fn target() -> Desk {
    Desk::in_danger(LOTS, 150)
}

/// The two instructions that can move a position, both valid as they stand.
fn both(desk: &mut Desk) -> [(Instruction, &'static str); 2] {
    let stranger = desk.stranger();
    let backstop = guard::backstop(stranger, desk.account(), &desk.phoenix(SOL), 0);
    [(desk.cut_ix(SOL, 5_000, 0, LOTS), "operator"), (backstop, "stranger")]
}

/// Applies `change` to a valid Cut and a valid Backstop and expects the guard to refuse both.
fn both_rejected(desk: &mut Desk, expected: GuardError, change: impl Fn(&mut Instruction)) {
    for (mut ix, signer) in both(desk) {
        change(&mut ix);
        rejected(desk.x.send(vec![ix], signer), expected);
    }
    untouched(desk);
}

#[track_caller]
fn untouched(desk: &mut Desk) {
    assert_eq!((desk.lots(SOL), desk.guard().actions), (LOTS, 0));
}

/// Puts a byte-for-byte copy of an account at a new address, owned by someone else's program.
fn forge(desk: &mut Desk, original: Pubkey) -> Pubkey {
    let mut account = desk.x.ctx.svm.get_account(&original).expect("original account");
    account.owner = Pubkey::new_unique();
    let forged = Pubkey::new_unique();
    desk.x.ctx.svm.set_account(forged, account).expect("account set");
    forged
}

#[test]
fn the_unchanged_instructions_pass() {
    for index in 0..2 {
        let mut desk = target();
        let (ix, signer) = both(&mut desk)[index].clone();
        passes(desk.x.send(vec![ix], signer));
        assert_eq!(desk.lots(SOL), LOTS / 2);
    }
}

#[test]
fn only_the_operator_can_cut() {
    let mut desk = target();
    let (owner, account, phoenix) = (desk.owner(), desk.account(), desk.phoenix(SOL));
    let stranger = desk.stranger();
    let seed = desk.trader.seed.clone();
    for (key, signer) in [(stranger, "stranger"), (owner, seed.as_str())] {
        let ix = guard::cut(key, account, &phoenix, 5_000, 0, LOTS);
        rejected(desk.x.send(vec![ix], signer), GuardError::NotOperator);
    }
    let mut unsigned = desk.cut_ix(SOL, 5_000, 0, LOTS);
    unsigned.accounts[0].is_signer = false;
    rejected(desk.x.send(vec![unsigned], "stranger"), GuardError::MissingSignature);
    untouched(&mut desk);
}

#[test]
fn a_replaced_operator_loses_its_power_at_once() {
    let mut desk = target();
    let new_operator = desk.x.ctx.add_signer("new-operator", 1_000_000_000);
    let old = desk.operator;
    let settings = Settings { operator: new_operator, ..desk.settings };
    passes(desk.update(settings));
    rejected(desk.cut(5_000, 0), GuardError::NotOperator);
    let account = desk.account();
    rejected(desk.x.send(vec![guard::hold(old, account, 10, 0)], "operator"), GuardError::NotOperator);
    untouched(&mut desk);
    let ix = guard::cut(new_operator, account, &desk.phoenix(SOL), 5_000, 0, LOTS);
    passes(desk.x.send(vec![ix], "new-operator"));
}

#[test]
fn another_traders_guard_is_refused() {
    let mut desk = target();
    // The attacker arms a guard on their own account with themselves as operator and no limits, then aims it at
    // someone else's account.
    let attacker = desk.x.add_trader("attacker", 500).expect("attacker registers");
    let (key, own_account) = (wallet(&attacker).expect("wallet"), trader_account(&attacker).expect("account"));
    let loose = Settings { flags: ANYTIME, max_slippage_bps: 500, ..Settings::new(key) };
    passes(desk.x.send(vec![guard::arm(key, own_account, &loose)], &attacker.seed));
    desk.x.delegate_to_guard(&attacker).expect("delegation passes");

    let phoenix = desk.phoenix(SOL);
    let mut their_guard_my_victim = guard::cut(key, own_account, &phoenix, 10_000, 0, LOTS);
    their_guard_my_victim.accounts[TRADER].pubkey = desk.account();
    rejected(desk.x.send(vec![their_guard_my_victim], &attacker.seed), GuardError::BadGuard);

    both_rejected(&mut desk, GuardError::BadGuard, |ix| ix.accounts[TRADER].pubkey = own_account);
    both_rejected(&mut desk, GuardError::BadGuard, |ix| ix.accounts[GUARD].pubkey = guard_address(&own_account));
}

#[test]
fn a_forged_guard_is_refused() {
    let mut desk = target();
    let real = guard_address(&desk.account());
    let forged = forge(&mut desk, real);
    both_rejected(&mut desk, GuardError::BadGuard, |ix| ix.accounts[GUARD].pubkey = forged);
    // Other accounts of the right owner don't pass for a guard either.
    both_rejected(&mut desk, GuardError::BadGuard, |ix| ix.accounts[GUARD].pubkey = SYSTEM_PROGRAM);
}

#[test]
fn fake_programs_are_refused() {
    let mut desk = target();
    for position in [PHOENIX, HAWKEYE] {
        for fake in [GUARD_PROGRAM, SYSTEM_PROGRAM, Pubkey::new_unique()] {
            both_rejected(&mut desk, GuardError::WrongProgram, |ix| ix.accounts[position].pubkey = fake);
        }
    }
    both_rejected(&mut desk, GuardError::WrongProgram, |ix| ix.accounts.swap(PHOENIX, HAWKEYE));
}

#[test]
fn accounts_phoenix_doesnt_own_are_refused() {
    let mut desk = target();
    let phoenix = desk.phoenix(SOL);
    let originals = [
        (LOG_AUTHORITY, None),
        (GLOBAL_CONFIG, Some(phoenix.global_config)),
        (PERP_ASSET_MAP, Some(phoenix.perp_asset_map)),
        (ORDERBOOK, Some(phoenix.orderbook)),
        (SPLINES, Some(phoenix.splines)),
        (TRADER_INDEX, Some(phoenix.global_trader_index[0])),
        (TRADER_BUFFER, Some(phoenix.active_trader_buffer[0])),
    ];
    for (position, original) in originals {
        let fake = original.map_or_else(Pubkey::new_unique, |key| forge(&mut desk, key));
        both_rejected(&mut desk, GuardError::NotPhoenix, |ix| ix.accounts[position].pubkey = fake);
    }
}

#[test]
fn a_trader_account_phoenix_doesnt_own_is_refused() {
    let mut desk = target();
    let account = desk.account();
    let real = desk.x.ctx.svm.get_account(&account).expect("trader account");
    let mut stolen = real.clone();
    stolen.owner = Pubkey::new_unique();
    let cut_and_backstop = both(&mut desk);
    desk.x.ctx.svm.set_account(account, stolen).expect("account set");
    for (ix, signer) in cut_and_backstop {
        rejected(desk.x.send(vec![ix], signer), GuardError::NotPhoenix);
    }
    desk.x.ctx.svm.set_account(account, real).expect("account set");
    untouched(&mut desk);
}

#[test]
fn another_markets_orderbook_is_refused() {
    let mut desk = target();
    let btc = desk.phoenix(BTC);
    both_rejected(&mut desk, GuardError::WrongMarket, |ix| ix.accounts[ORDERBOOK].pubkey = btc.orderbook);
    both_rejected(&mut desk, GuardError::WrongMarket, |ix| {
        ix.accounts[ORDERBOOK].pubkey = btc.orderbook;
        ix.accounts[SPLINES].pubkey = btc.splines;
    });
    // The other way round: SOL's accounts, but the instruction names BTC.
    both_rejected(&mut desk, GuardError::WrongMarket, |ix| ix.data[1..5].copy_from_slice(&1_u32.to_le_bytes()));
    both_rejected(&mut desk, GuardError::WrongMarket, |ix| ix.data[1..5].copy_from_slice(&99_u32.to_le_bytes()));
    // Any other Phoenix account in the orderbook's place.
    let phoenix = desk.phoenix(SOL);
    both_rejected(&mut desk, GuardError::WrongMarket, |ix| ix.accounts[ORDERBOOK].pubkey = phoenix.global_config);
}

/// The guard leaves these checks to Phoenix and Hawkeye. This proves that they make them.
#[test]
fn phoenix_refuses_mixed_up_accounts_of_its_own() {
    let mut desk = target();
    let (sol, btc) = (desk.phoenix(SOL), desk.phoenix(BTC));
    let other = desk.x.add_trader("other", 500).expect("registers");
    let other = trader_account(&other).expect("account");
    let swaps: [(usize, Pubkey); 8] = [
        (SPLINES, btc.splines),
        (SPLINES, sol.orderbook),
        (PERP_ASSET_MAP, sol.global_config),
        (PERP_ASSET_MAP, other),
        (TRADER_INDEX, sol.active_trader_buffer[0]),
        (TRADER_INDEX, other),
        (TRADER_BUFFER, sol.global_trader_index[0]),
        (TRADER_BUFFER, other),
    ];
    for (position, key) in swaps {
        for (mut ix, signer) in both(&mut desk) {
            ix.accounts[position].pubkey = key;
            let error = desk.x.send(vec![ix], signer).expect_err("a wrong account must not pass");
            let logs = describe(&error);
            let refused_by = |program: &str| logs.contains(&format!("Program {program} failed"));
            assert!(
                refused_by("RiSeVw3ZjNfsaXPRb4mgaqYaEEt41pNNJoDvVh7pgQj")
                    || refused_by("EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih"),
                "account {position} replaced by {key}: {logs}"
            );
        }
        untouched(&mut desk);
    }
}

#[test]
fn the_account_list_must_be_exact() {
    let mut desk = target();
    let wrong = GuardError::WrongAccounts;
    both_rejected(&mut desk, wrong, |ix| ix.accounts.push(AccountMeta::new_readonly(SYSTEM_PROGRAM, false)));
    both_rejected(&mut desk, wrong, |ix| ix.accounts.truncate(TRADER_BUFFER));
    both_rejected(&mut desk, wrong, |ix| ix.accounts.truncate(SPLINES));
    both_rejected(&mut desk, wrong, |ix| ix.accounts.clear());
    // The last two data bytes count the index accounts.
    for counts in [[0, 2], [2, 0], [0, 0], [2, 1], [255, 255]] {
        both_rejected(&mut desk, wrong, |ix| {
            let end = ix.data.len();
            ix.data[end - 2..].copy_from_slice(&counts);
        });
    }
    both_rejected(&mut desk, GuardError::BadInstruction, |ix| ix.data.push(0));
    both_rejected(&mut desk, GuardError::BadInstruction, |ix| ix.data.truncate(12));
}

#[test]
fn nothing_works_after_disarm() {
    let mut desk = target();
    let instructions = both(&mut desk);
    let (owner, account, seed) = (desk.owner(), desk.account(), desk.trader.seed.clone());
    let disarm = guard::disarm(owner, account);
    passes(desk.x.send(vec![disarm.clone()], &seed));
    for (ix, signer) in instructions {
        rejected(desk.x.send(vec![ix], signer), GuardError::BadGuard);
    }
    let hold = guard::hold(desk.operator, account, 10, 0);
    rejected(desk.x.send(vec![hold], "operator"), GuardError::BadGuard);
    let update = guard::update(owner, account, &desk.settings);
    rejected(desk.x.send(vec![update], &seed), GuardError::BadGuard);
    rejected(desk.x.send(vec![disarm], &seed), GuardError::BadGuard);
    assert_eq!(desk.lots(SOL), LOTS);
}

/// Funding the closed guard inside the same transaction must not bring it back to life.
#[test]
fn a_disarmed_guard_cant_be_revived_in_the_same_transaction() {
    let mut desk = target();
    let (owner, account, seed) = (desk.owner(), desk.account(), desk.trader.seed.clone());
    let mut transfer = vec![2, 0, 0, 0];
    transfer.extend(2_000_000_u64.to_le_bytes());
    let refund = Instruction {
        program_id: SYSTEM_PROGRAM,
        accounts: vec![AccountMeta::new(owner, true), AccountMeta::new(guard_address(&account), false)],
        data: transfer,
    };
    let cut = desk.cut_ix(SOL, 5_000, 0, LOTS);
    let bundle = vec![guard::disarm(owner, account), refund.clone(), cut.clone()];
    rejected(desk.x.send(bundle, &seed), GuardError::BadGuard);
    untouched(&mut desk);

    passes(desk.x.send(vec![guard::disarm(owner, account), refund], &seed));
    rejected(desk.x.send(vec![cut], "operator"), GuardError::BadGuard);
    assert_eq!(desk.lots(SOL), LOTS);
}

/// Whoever runs the backstop can trade against it in the same transaction. The slippage limit caps what that costs.
#[test]
fn a_cut_never_fills_below_the_owners_slippage_limit() {
    let mut desk = target();
    desk.x.ctx.remove_spline_liquidity(SOL).expect("the market maker leaves");
    let attacker = desk.x.add_trader("attacker", 100_000).expect("attacker registers");
    let mark = desk.x.mark_usd(SOL).expect("mark");
    let bid_at = |desk: &mut Desk, price: f64| {
        let bid = desk.x.ctx.limit_order(&attacker, SOL, Side::Bid, 100.0, price).expect("order builds");
        passes(desk.x.send(vec![bid], &attacker.seed));
    };
    // The only bid left is the attacker's, 1.1% below the mark. The owner allows 1%.
    bid_at(&mut desk, mark * 0.989);
    rejected(desk.backstop(0), GuardError::NotReduced);
    untouched(&mut desk);
    // At 0.9% below it fills, and that's the worst the owner agreed to.
    bid_at(&mut desk, mark * 0.991);
    passes(desk.backstop(0));
    assert_eq!(desk.lots(SOL), LOTS / 2);
}
