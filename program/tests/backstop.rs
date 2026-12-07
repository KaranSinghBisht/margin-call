//! Backstop: nobody answered the phone, so anyone may make the cut the owner chose in advance.

mod common;

use common::{Desk, LOTS, deep_book, event, passes, rejected};
use margin_call_guard::error::GuardError;
use margin_call_sim::SOL;
use margin_call_sim::guard::{CutEvent, Settings};

const BACKSTOP: u8 = 4;

#[test]
fn a_stranger_can_run_it_below_the_act_line() {
    for lots in [LOTS, -LOTS] {
        let mut desk = Desk::in_danger(lots, 150);
        let before = desk.distance(SOL).expect("a liquidation price");
        let sent = desk.backstop(0);
        let logged = event(&sent);
        println!("Backstop on {lots} lots: {} compute units", passes(sent).metadata.compute_units_consumed);

        assert_eq!(desk.lots(SOL), lots / 2, "the owner chose half");
        let after = desk.distance(SOL);
        let expected = CutEvent {
            tag: BACKSTOP,
            asset_id: 0,
            lots_before: lots,
            lots_after: lots / 2,
            distance_before_bps: Some(before),
            distance_after_bps: after,
            actions: 1,
        };
        assert_eq!(logged, expected);
        assert!(after > Some(before), "further away: {before} -> {after:?}");
        assert_eq!((desk.guard().actions, desk.guard().last_action_slot), (1, desk.x.slot()));
    }
}

#[test]
fn it_is_refused_above_the_act_line_even_inside_the_call_line() {
    for lots in [LOTS, -LOTS] {
        let mut desk = Desk::in_danger(lots, 300);
        rejected(desk.backstop(0), GuardError::NotInDanger);
        assert_eq!((desk.lots(SOL), desk.guard().actions), (lots, 0));
    }
}

#[test]
fn it_is_allowed_exactly_at_the_act_line_and_not_before_it() {
    for lots in [LOTS, -LOTS] {
        let mut desk = Desk::in_danger(lots, 150);
        let distance = u16::try_from(desk.distance(SOL).expect("a liquidation price")).expect("in range");
        let line = |act_line_bps| Settings { act_line_bps, ..Settings::new(desk.operator) };
        let (just_outside, exactly_at) = (line(distance - 1), line(distance));
        passes(desk.update(just_outside));
        rejected(desk.backstop(0), GuardError::NotInDanger);
        passes(desk.update(exactly_at));
        passes(desk.backstop(0));
    }
}

#[test]
fn the_owner_decides_how_much_it_cuts() {
    for (backstop_cut_bps, left) in [(2_500, 4_200), (5_000, 2_800), (10_000, 0)] {
        let mut desk = Desk::in_danger(LOTS, 150);
        let settings = Settings { backstop_cut_bps, ..desk.settings };
        passes(desk.update(settings));
        passes(desk.backstop(0));
        assert_eq!(desk.lots(SOL), left);
    }
}

#[test]
fn the_owner_can_turn_it_off() {
    let mut desk = Desk::in_danger(LOTS, 150);
    let off = Settings { backstop_cut_bps: 0, ..desk.settings };
    passes(desk.update(off));
    rejected(desk.backstop(0), GuardError::BackstopOff);
    passes(desk.cut(5_000, 0));
}

#[test]
fn it_waits_for_a_hold_to_end() {
    let mut desk = Desk::in_danger(LOTS, 150);
    passes(desk.hold(100, 0));
    rejected(desk.backstop(1), GuardError::OnHold);
    desk.x.warp(100).expect("time passes");
    assert_eq!(desk.x.slot(), desk.guard().hold_until_slot);
    rejected(desk.backstop(1), GuardError::OnHold);
    desk.x.warp(1).expect("time passes");
    passes(desk.backstop(1));
    assert_eq!(desk.lots(SOL), LOTS / 2);
}

#[test]
fn it_waits_25_slots_after_any_action() {
    let mut desk = Desk::in_danger(LOTS, 150);
    passes(desk.backstop(0));
    // The price keeps falling, so the smaller position is in danger again at once.
    assert!(desk.move_to(150) <= 200);
    rejected(desk.backstop(1), GuardError::TooSoon);
    desk.x.warp(24).expect("time passes");
    rejected(desk.backstop(1), GuardError::TooSoon);
    desk.x.warp(1).expect("time passes");
    passes(desk.backstop(1));
    assert_eq!((desk.lots(SOL), desk.guard().actions), (LOTS / 4, 2));
}

#[test]
fn two_strangers_cant_both_run_it() {
    let mut desk = Desk::in_danger(LOTS, 150);
    passes(desk.backstop(0));
    desk.x.warp(1).expect("time passes");
    rejected(desk.backstop(0), GuardError::StaleActions);
    assert_eq!(desk.lots(SOL), LOTS / 2);
}

#[test]
fn it_fails_if_the_book_is_too_thin_for_the_slippage_limit() {
    let mut desk = Desk::in_danger(LOTS, 150);
    desk.x.ctx.set_spline_liquidity(SOL, deep_book().spread_bps(300)).expect("quotes move away");
    rejected(desk.backstop(0), GuardError::NotReduced);
    assert_eq!((desk.lots(SOL), desk.guard().actions), (LOTS, 0));
}

#[test]
fn it_still_works_if_the_price_jumped_past_liquidation_before_the_liquidator_came() {
    for lots in [LOTS, -LOTS] {
        let mut desk = Desk::in_danger(lots, 450);
        let mark = desk.x.mark_usd(SOL).expect("mark");
        desk.x.set_mark(SOL, if lots > 0 { mark * 0.95 } else { mark * 1.05 }).expect("the price jumps");
        assert_eq!(desk.x.margin(&desk.trader).expect("margin").is_liquidatable, 1);
        assert_eq!(desk.distance(SOL), Some(0));
        let sent = desk.backstop(0);
        let event = event(&sent);
        println!("{event:?}");
        assert_eq!((event.distance_before_bps, event.lots_after), (Some(0), lots / 2));
    }
}

#[test]
fn theres_nothing_to_do_without_a_position() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    rejected(desk.backstop(0), GuardError::NotInDanger);
}
