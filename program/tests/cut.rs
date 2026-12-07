//! Cut: the operator shrinks a position after a phone call, and only when the owner's rules allow it.

mod common;

use common::{Desk, LOTS, deep_book, event, passes, rejected};
use margin_call_guard::error::GuardError;
use margin_call_sim::guard::{ANYTIME, CutEvent, Settings};
use margin_call_sim::{BTC, SOL};
use phoenix_rise_ix::types::Side;
use phoenix_rise_litesvm_test::{OrderOptions, OrderSize};

const CUT: u8 = 2;

/// Cuts a position that's in danger and checks everything the spec promises about it.
fn cut_and_check(lots: i64, cut_bps: u16, expected_lots_after: i64) {
    let mut desk = Desk::in_danger(lots, 450);
    let before = desk.distance(SOL).expect("a liquidation price");
    let sent = desk.cut(cut_bps, 0);
    let event = event(&sent);
    println!("Cut {lots} lots by {cut_bps} bps: {} compute units", passes(sent).metadata.compute_units_consumed);

    assert_eq!(desk.lots(SOL), expected_lots_after);
    let after = desk.distance(SOL);
    let logged = CutEvent {
        tag: CUT,
        asset_id: 0,
        lots_before: lots,
        lots_after: expected_lots_after,
        distance_before_bps: Some(before),
        distance_after_bps: after,
        actions: 1,
    };
    assert_eq!(event, logged, "the event says what Phoenix says");
    let further = after.is_none_or(|after| if cut_bps >= 5_000 { after > before } else { after >= before });
    assert!(further, "{before} -> {after:?}");

    let guard = desk.guard();
    assert_eq!((guard.actions, guard.last_action_slot), (1, desk.x.slot()));
    assert_eq!(guard.settings, desk.settings);
}

#[test]
fn cuts_a_long_in_half() {
    cut_and_check(LOTS, 5_000, LOTS / 2);
}

#[test]
fn cuts_a_short_in_half() {
    cut_and_check(-LOTS, 5_000, -LOTS / 2);
}

#[test]
fn closes_a_long() {
    cut_and_check(LOTS, 10_000, 0);
}

#[test]
fn closes_a_short() {
    cut_and_check(-LOTS, 10_000, 0);
}

#[test]
fn a_cut_still_works_when_it_moves_the_mark_itself() {
    let mut desk = Desk::with_phoenix_mark();
    desk.arm_and_delegate();
    desk.open(SOL, LOTS);
    desk.move_to(450);
    let mark = desk.x.mark_usd(SOL).expect("mark");
    let sent = desk.cut(5_000, 0);
    let event = event(&sent);
    assert!(desk.x.mark_usd(SOL).expect("mark") < mark, "selling pushed Phoenix's mark down");
    assert_eq!((event.lots_before, event.lots_after), (LOTS, LOTS / 2));
    assert_eq!(event.distance_after_bps, desk.distance(SOL), "measured after the trade, not before");
}

#[test]
fn an_odd_size_rounds_up_to_a_whole_lot() {
    cut_and_check(5_599, 5_000, 2_799);
    cut_and_check(-5_599, 1, -5_598);
}

#[test]
fn a_cut_is_allowed_exactly_at_the_call_line_and_not_before_it() {
    for lots in [LOTS, -LOTS] {
        let mut desk = Desk::in_danger(lots, 450);
        let distance = u16::try_from(desk.distance(SOL).expect("a liquidation price")).expect("in range");
        let line = |call_line_bps| Settings { call_line_bps, ..Settings::new(desk.operator) };
        let (just_outside, exactly_at) = (line(distance - 1), line(distance));

        passes(desk.update(just_outside));
        rejected(desk.cut(5_000, 0), GuardError::NotInDanger);
        assert_eq!((desk.lots(SOL), desk.guard().actions), (lots, 0), "nothing changed");

        passes(desk.update(exactly_at));
        passes(desk.cut(5_000, 0));
        assert_eq!(desk.lots(SOL), lots / 2);
    }
}

#[test]
fn a_healthy_position_is_cut_only_if_the_owner_set_anytime() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    desk.open(SOL, LOTS);
    assert!(desk.distance(SOL).expect("a liquidation price") > 1_000);
    rejected(desk.cut(5_000, 0), GuardError::NotInDanger);
    assert_eq!(desk.lots(SOL), LOTS);

    let anytime = Settings { flags: ANYTIME, ..desk.settings };
    passes(desk.update(anytime));
    passes(desk.cut(5_000, 0));
    assert_eq!(desk.lots(SOL), LOTS / 2);

    let danger_only = Settings { flags: 0, ..desk.settings };
    passes(desk.update(danger_only));
    rejected(desk.cut(5_000, 1), GuardError::NotInDanger);
}

#[test]
fn a_retry_cant_cut_twice() {
    let mut desk = Desk::in_danger(LOTS, 450);
    let anytime = Settings { flags: ANYTIME, ..desk.settings };
    passes(desk.update(anytime));
    passes(desk.cut(5_000, 0));
    desk.x.warp(1).expect("time passes");
    rejected(desk.cut(5_000, 0), GuardError::StaleActions);
    assert_eq!(desk.lots(SOL), LOTS / 2, "the retry changed nothing");
    rejected(desk.cut(5_000, 2), GuardError::StaleActions);

    passes(desk.cut(5_000, 1));
    assert_eq!((desk.lots(SOL), desk.guard().actions), (LOTS / 4, 2));
}

#[test]
fn two_cuts_in_one_transaction_cant_share_a_count() {
    let mut desk = Desk::in_danger(LOTS, 450);
    let cut = desk.cut_ix(SOL, 5_000, 0, LOTS);
    rejected(desk.x.send(vec![cut.clone(), cut], "operator"), GuardError::StaleActions);
    assert_eq!((desk.lots(SOL), desk.guard().actions), (LOTS, 0), "both were undone");
}

#[test]
fn a_cut_must_be_between_one_bps_and_everything() {
    let mut desk = Desk::in_danger(LOTS, 450);
    for cut_bps in [0, 10_001, u16::MAX] {
        rejected(desk.cut(cut_bps, 0), GuardError::BadCut);
    }
    passes(desk.cut(1, 0));
    assert_eq!(desk.lots(SOL), LOTS - 1);
}

#[test]
fn theres_nothing_to_cut_without_a_position() {
    let mut desk = Desk::new();
    desk.arm_and_delegate();
    rejected(desk.cut(5_000, 0), GuardError::NotInDanger);
    let anytime = Settings { flags: ANYTIME, ..desk.settings };
    passes(desk.update(anytime));
    rejected(desk.cut(5_000, 0), GuardError::NoPosition);
}

#[test]
fn a_cut_fails_if_the_book_is_too_thin_for_the_slippage_limit() {
    for lots in [LOTS, -LOTS] {
        let mut desk = Desk::in_danger(lots, 450);
        // The nearest quote is now 3% from the mark, and this owner allows 1%.
        desk.x.ctx.set_spline_liquidity(SOL, deep_book().spread_bps(300)).expect("quotes move away");
        rejected(desk.cut(5_000, 0), GuardError::NotReduced);
        assert_eq!((desk.lots(SOL), desk.guard().actions), (lots, 0), "nothing changed");

        let wider = Settings { max_slippage_bps: 500, ..desk.settings };
        passes(desk.update(wider));
        passes(desk.cut(5_000, 0));
        assert_eq!(desk.lots(SOL), lots / 2);
    }
}

#[test]
fn a_partial_fill_still_counts_and_the_event_says_how_much() {
    let mut desk = Desk::in_danger(LOTS, 450);
    desk.x.ctx.set_spline_liquidity(SOL, deep_book().base_lots_per_tick(10)).expect("a thin book");
    let sent = desk.cut(10_000, 0);
    let event = event(&sent);
    let left = desk.lots(SOL);
    assert!(0 < left && left < LOTS, "{left} lots left");
    assert_eq!((event.lots_before, event.lots_after, event.actions), (LOTS, left, 1));
}

#[test]
fn the_owners_own_resting_order_cant_block_a_cut() {
    let mut desk = Desk::in_danger(LOTS, 450);
    // The middle of the market maker's spread is the best bid, so it's the first order a selling cut meets.
    let mark = desk.x.mark_usd(SOL).expect("mark");
    let bid = desk.x.ctx.limit_order(&desk.trader, SOL, Side::Bid, 1.0, mark).expect("order builds");
    passes(desk.x.send(vec![bid], &desk.trader.seed.clone()));
    assert_eq!(desk.lots(SOL), LOTS, "the bid rests, it didn't fill");

    passes(desk.cut(10_000, 0));
    assert_eq!(desk.lots(SOL), 0, "fully closed in spite of the bid");
    let left = desk.x.position(&desk.trader, SOL).expect("position").has_position_or_orders;
    assert_eq!(left, 0, "Phoenix cancelled the bid instead of trading the owner against themselves");
}

/// A careful trader has a stop loss, a take profit and a limit order for the whole position, all waiting.
#[test]
fn the_owners_exit_orders_dont_block_a_cut() {
    for lots in [LOTS, -LOTS] {
        let mut desk = Desk::in_danger(lots, 450);
        let mark = desk.x.mark_usd(SOL).expect("mark");
        let (side, better) = if lots > 0 { (Side::Ask, 1.1) } else { (Side::Bid, 0.9) };
        desk.x.ctx.create_conditional_orders_account(&desk.trader).expect("room for triggers");
        desk.x.ctx.place_stop_loss(&desk.trader, SOL, mark * (2.0 - better)).expect("stop loss");
        desk.x.ctx.place_take_profit(&desk.trader, SOL, mark * better).expect("take profit");
        let size = OrderSize::BaseLots(lots.unsigned_abs());
        let options = OrderOptions::default().reduce_only(true);
        let exit = desk.x.ctx.limit_order_with(&desk.trader, SOL, side, size, mark * better, options);
        passes(desk.x.send(vec![exit.expect("order builds")], &desk.trader.seed.clone()));

        passes(desk.cut(5_000, 0));
        assert_eq!(desk.lots(SOL), lots / 2);
        desk.move_to(150);
        desk.x.warp(25).expect("time passes");
        passes(desk.backstop(1));
        assert_eq!(desk.lots(SOL), lots / 4);
    }
}

#[test]
fn with_two_positions_only_the_named_one_is_cut() {
    for (sol, btc) in [(LOTS, -20), (-LOTS, 20)] {
        let mut desk = Desk::new();
        desk.arm_and_delegate();
        desk.open(SOL, sol);
        desk.open(BTC, btc);
        desk.move_to(400);

        passes(desk.cut(5_000, 0));
        assert_eq!((desk.lots(SOL), desk.lots(BTC)), (sol / 2, btc), "BTC is untouched");

        let anytime = Settings { flags: ANYTIME, ..desk.settings };
        passes(desk.update(anytime));
        let cut = desk.cut_ix(BTC, 10_000, 1, btc);
        let sent = desk.x.send(vec![cut], "operator");
        assert_eq!(event(&sent).asset_id, 1);
        assert_eq!((desk.lots(SOL), desk.lots(BTC)), (sol / 2, 0), "SOL is untouched");
    }
}

/// The owner agrees to a cut of `lots`, then trades before it arrives. Cuts are allowed at any time, so only the
/// agreed size can stop this one.
fn traded_after_agreeing(lots: i64, traded: i64) -> Desk {
    let mut desk = Desk::new();
    desk.settings.flags = ANYTIME;
    desk.arm_and_delegate();
    desk.open(SOL, lots);
    desk.open(SOL, traded);
    desk
}

#[test]
fn a_share_agreed_for_one_position_doesnt_apply_to_a_larger_one() {
    for side in [1, -1] {
        let mut desk = traded_after_agreeing(side * 2_800, side * 1_200);
        rejected(desk.cut_agreed(5_000, 0, side * 2_800), GuardError::PositionChanged);
        rejected(desk.cut_agreed(5_000, 0, side * 3_999), GuardError::PositionChanged);
        rejected(desk.cut_agreed(5_000, 0, 0), GuardError::PositionChanged);
        assert_eq!((desk.lots(SOL), desk.guard().actions), (side * 4_000, 0), "nothing changed");
        passes(desk.cut_agreed(5_000, 0, side * 4_000));
        assert_eq!(desk.lots(SOL), side * 2_000);
    }
}

#[test]
fn a_share_agreed_for_a_long_doesnt_apply_to_a_short() {
    for side in [1, -1] {
        let mut desk = traded_after_agreeing(side * 2_800, side * -5_000);
        rejected(desk.cut_agreed(10_000, 0, side * 2_800), GuardError::PositionChanged);
        assert_eq!(desk.lots(SOL), side * -2_200, "the new position stays open");
        passes(desk.cut_agreed(10_000, 0, side * -2_200));
        assert_eq!(desk.lots(SOL), 0);
    }
}

#[test]
fn a_position_that_shrank_is_cut_by_less_than_was_agreed() {
    let mut desk = traded_after_agreeing(2_800, -800);
    passes(desk.cut_agreed(5_000, 0, 2_800));
    assert_eq!(desk.lots(SOL), 1_000, "half of what was left");
}
