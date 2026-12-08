//! Hold: the owner says "not now" on the phone, and the operator pauses the backstop for up to 9,000 slots, about half an hour.

mod common;

use common::{Desk, LOTS, passes, rejected};
use margin_call_guard::error::GuardError;
use margin_call_sim::SOL;
use margin_call_sim::guard;

#[test]
fn a_hold_pauses_the_backstop_until_a_slot_and_counts_as_an_action() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    let now = desk.x.slot();
    let sent = passes(desk.hold(9_000, 0));
    println!("Hold: {} compute units", sent.metadata.compute_units_consumed);
    let guard = desk.guard();
    assert_eq!((guard.hold_until_slot, guard.last_action_slot, guard.actions), (now + 9_000, now, 1));
    assert_eq!(guard.settings, desk.settings);
}

#[test]
fn a_hold_is_at_most_9000_slots() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    for slots in [9_001, u32::MAX] {
        rejected(desk.hold(slots, 0), GuardError::HoldTooLong);
    }
    assert_eq!(desk.guard().hold_until_slot, 0);
    passes(desk.hold(9_000, 0));
}

#[test]
fn only_the_operator_can_hold() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    let (owner, account, stranger) = (desk.owner(), desk.account(), desk.stranger());
    let seed = desk.trader.seed.clone();
    rejected(desk.x.send(vec![guard::hold(stranger, account, 100, 0)], "stranger"), GuardError::NotOperator);
    rejected(desk.x.send(vec![guard::hold(owner, account, 100, 0)], &seed), GuardError::NotOperator);

    let mut unsigned = guard::hold(desk.operator, account, 100, 0);
    unsigned.accounts[0].is_signer = false;
    rejected(desk.x.send(vec![unsigned], "stranger"), GuardError::MissingSignature);
    assert_eq!(desk.guard().actions, 0);
}

#[test]
fn a_retry_cant_extend_a_hold() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    passes(desk.hold(100, 0));
    let until = desk.guard().hold_until_slot;
    desk.x.warp(50).expect("time passes");
    rejected(desk.hold(100, 0), GuardError::StaleActions);
    assert_eq!(desk.guard().hold_until_slot, until);
}

#[test]
fn the_operator_can_end_a_hold_early() {
    let mut desk = Desk::in_danger(LOTS, 150);
    passes(desk.hold(9_000, 0));
    desk.x.warp(100).expect("time passes");
    rejected(desk.backstop(1), GuardError::OnHold);
    passes(desk.hold(0, 1));
    desk.x.warp(25).expect("time passes");
    passes(desk.backstop(2));
    assert_eq!(desk.lots(SOL), LOTS / 2);
}

#[test]
fn a_hold_doesnt_stop_the_operator_from_cutting() {
    let mut desk = Desk::in_danger(LOTS, 450);
    passes(desk.hold(9_000, 0));
    passes(desk.cut(5_000, 1));
    assert_eq!((desk.lots(SOL), desk.guard().actions), (LOTS / 2, 2));
}
