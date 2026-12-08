//! The guard's only power is the trading delegation the owner gave it on Phoenix. The owner keeps everything else.

mod common;

use common::{Desk, LOTS, Sent, custom_code, passes, rejected};
use margin_call_guard::error::GuardError;
use margin_call_sim::SOL;
use margin_call_sim::exchange::{trader_account, wallet};
use margin_call_sim::guard::{self, ERROR_BASE, Settings, guard_address};
use phoenix_rise_ix::sync_parent_to_child::{SyncParentToChildParams, create_sync_parent_to_child_ix};
use phoenix_rise_ix::types::Side;
use phoenix_rise_ix::withdraw_funds::{WithdrawFundsParams, create_withdraw_funds_ix};
use phoenix_rise_litesvm_test::{OrderOptions, OrderSize};
use solana_instruction::Instruction;
use solana_pubkey::Pubkey;

/// Fails unless Phoenix, not the guard, refused the order.
#[track_caller]
fn phoenix_refused(sent: Sent) {
    let error = sent.expect_err("Phoenix should refuse this");
    let code = custom_code(&error);
    assert!(code.is_none_or(|code| !(ERROR_BASE..ERROR_BASE + 100).contains(&code)), "{error}");
    let logs = error.metadata.as_ref().map(|failed| failed.meta.logs.join("\n")).unwrap_or_default();
    assert!(logs.contains("EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih failed"), "{error}\n{logs}");
    println!("Phoenix said: {error}");
}

/// Where Phoenix keeps the delegate in a trader account. The server reads it to tell whether a guard is connected.
const POSITION_AUTHORITY: std::ops::Range<usize> = 120..152;

#[test]
fn the_delegate_is_where_the_spec_says() {
    let mut desk = Desk::new();
    let delegate = |desk: &Desk| {
        let account = desk.x.ctx.svm.get_account(&desk.account()).expect("trader account");
        let guard = guard_address(&desk.account());
        println!("guard found at {:?}", account.data.windows(32).position(|bytes| bytes == guard.as_ref()));
        account.data[POSITION_AUTHORITY].to_vec()
    };
    assert_eq!(delegate(&desk), desk.owner().to_bytes(), "a new account trades with its owner's key");
    desk.arm_and_delegate();
    assert_eq!(delegate(&desk), guard_address(&desk.account()).to_bytes());
}

#[test]
fn the_owner_can_still_trade_with_the_guard_armed() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    desk.open(SOL, LOTS);
    desk.open(SOL, -1_000);
    assert_eq!(desk.lots(SOL), LOTS - 1_000);
}

#[test]
fn the_guard_cant_cut_before_the_owner_delegates() {
    let mut desk = Desk::new();
    let arm = guard::arm(desk.owner(), desk.account(), &desk.settings);
    passes(desk.x.send(vec![arm], &desk.trader.seed.clone()));
    desk.open(SOL, LOTS);
    desk.move_to(150);
    phoenix_refused(desk.cut(5_000, 0));
    phoenix_refused(desk.backstop(0));
    assert_eq!((desk.lots(SOL), desk.guard().actions), (LOTS, 0));
}

#[test]
fn the_guard_cant_cut_after_the_owner_takes_the_delegation_back() {
    let mut desk = Desk::in_danger(LOTS, 150);
    desk.x.ctx.reset_position_authority(&desk.trader).expect("the owner can always take it back");
    phoenix_refused(desk.cut(5_000, 0));
    phoenix_refused(desk.backstop(0));
    assert_eq!((desk.lots(SOL), desk.guard().actions), (LOTS, 0));
}

#[test]
fn the_operator_key_cant_trade_on_phoenix_by_itself() {
    let mut desk = Desk::in_danger(LOTS, 150);
    for side in [Side::Ask, Side::Bid] {
        let options = OrderOptions::default().signer(desk.operator);
        let size = OrderSize::BaseLots(100);
        let limit = if matches!(side, Side::Ask) { 60.0 } else { 70.0 };
        let order = desk.x.ctx.market_order_with(&desk.trader, SOL, side, size, limit, options);
        phoenix_refused(desk.x.send(vec![order.expect("order builds")], "operator"));
    }
    assert_eq!(desk.lots(SOL), LOTS);
}

/// Phoenix's own withdraw instruction for the trader's account, with `signer` where the owner's wallet belongs.
fn withdrawal(desk: &Desk, signer: Pubkey, usdc_atoms: u64) -> Instruction {
    let key = |text: &str| text.parse::<Pubkey>().expect("an address");
    let (keys, phoenix) = (&desk.x.ctx.fixture.addresses, desk.phoenix(SOL));
    let params = WithdrawFundsParams::builder()
        .trader(signer)
        .trader_account(desk.account())
        .perp_asset_map(phoenix.perp_asset_map)
        .global_vault(key(&keys.global_vault))
        .trader_token_account(key(&desk.trader.phoenix_token_account))
        .global_trader_index(phoenix.global_trader_index)
        .active_trader_buffer(phoenix.active_trader_buffer)
        .withdraw_queue(key(&keys.withdraw_queue))
        .amount(usdc_atoms)
        .build()
        .expect("withdraw params");
    create_withdraw_funds_ix(params).expect("withdraw instruction").into()
}

#[test]
fn neither_our_key_nor_the_trade_only_key_can_withdraw() {
    const ONE_DOLLAR: u64 = 1_000_000;
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    phoenix_refused(desk.x.send(vec![withdrawal(&desk, desk.operator, ONE_DOLLAR)], "operator"));

    // The guard has no instruction that withdraws, so it can't even ask. An ordinary key holding the same
    // trade-only right can ask, and Phoenix says no.
    let delegate = desk.x.ctx.add_signer("delegate", 1_000_000_000);
    desk.x.ctx.delegate_position_authority(&desk.trader, delegate).expect("the owner delegates");
    phoenix_refused(desk.x.send(vec![withdrawal(&desk, delegate, ONE_DOLLAR)], "delegate"));

    // The same instruction from the owner goes through, so what Phoenix refused was the signer.
    passes(desk.x.send(vec![withdrawal(&desk, desk.owner(), ONE_DOLLAR)], &desk.trader.seed.clone()));
}

#[test]
fn an_isolated_account_has_its_own_guard_and_syncing_it_disconnects_the_guard() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    let parent = desk.trader.clone();
    let child = desk.x.ctx.open_funded_child(&parent, 1, 300.0).expect("an isolated account opens");
    let (owner, account) = (wallet(&child).expect("wallet"), trader_account(&child).expect("account"));
    assert_ne!(guard_address(&account), guard_address(&desk.account()));

    passes(desk.x.send(vec![guard::arm(owner, account, &Settings::new(desk.operator))], &child.seed));
    desk.x.delegate_to_guard(&child).expect("the child delegates to its own guard");
    desk.x.trade(&child, SOL, Side::Bid, 3_000).expect("the position opens");
    desk.x.move_to_distance(&child, SOL, 450).expect("price moves");

    // The parent's guard can't be used on the child.
    let phoenix = desk.phoenix(SOL);
    let mut wrong_guard = guard::cut(desk.operator, account, &phoenix, 5_000, 0, 3_000);
    wrong_guard.accounts[1].pubkey = guard_address(&desk.account());
    rejected(desk.x.send(vec![wrong_guard], "operator"), GuardError::BadGuard);

    passes(desk.x.send(vec![guard::cut(desk.operator, account, &phoenix, 5_000, 0, 3_000)], "operator"));
    assert_eq!(desk.x.position(&child, SOL).expect("position").base_lots, 1_500);

    // Syncing copies the parent's delegate over the child's. From then on the child's guard can't sign.
    let sync = SyncParentToChildParams::builder()
        .trader_wallet(owner)
        .parent_trader_account(desk.account())
        .child_trader_account(account)
        .global_trader_index(phoenix.global_trader_index.clone())
        .build()
        .expect("sync params");
    let sync = create_sync_parent_to_child_ix(sync).expect("sync instruction");
    passes(desk.x.send(vec![sync.into()], &child.seed));
    desk.x.move_to_distance(&child, SOL, 450).expect("price moves");
    phoenix_refused(desk.x.send(vec![guard::cut(desk.operator, account, &phoenix, 5_000, 1, 1_500)], "operator"));
    assert_eq!(desk.x.position(&child, SOL).expect("position").base_lots, 1_500);

    desk.x.delegate_to_guard(&child).expect("the owner reconnects it");
    passes(desk.x.send(vec![guard::cut(desk.operator, account, &phoenix, 5_000, 1, 1_500)], "operator"));
    assert_eq!(desk.x.position(&child, SOL).expect("position").base_lots, 750);
}
