//! Byte layouts and arithmetic, checked against the official SDK and the spec. No VM needed.

use margin_call_guard::cut::Position;
use margin_call_guard::error::GuardError;
use margin_call_guard::hawkeye::{
    NO_LIQUIDATION_PRICE, VIEW_LIQUIDATION_PRICE, VIEW_MARGIN_FOR_ASSET, distance_bps, view_data,
};
use margin_call_guard::phoenix::{ReduceOrder, Side};
use margin_call_guard::state::{Guard, Settings};
use margin_call_sim::guard::{ERROR_BASE, GuardAccount};
use phoenix_rise_ix::constants::{
    PROD_PHOENIX_GLOBAL_CONFIGURATION, PROD_PHOENIX_LOG_AUTHORITY, PROD_PHOENIX_PROGRAM_ID,
};
use phoenix_rise_ix::hawkeye::{
    HAWKEYE_PROGRAM_ID, HawkeyeTraderViewAccounts, create_hawkeye_view_liquidation_price_ix,
    create_hawkeye_view_margin_for_asset_ix,
};
use phoenix_rise_ix::market_order::{MarketOrderParams, create_place_market_order_ix};
use phoenix_rise_ix::types::{OrderFlags, SelfTradeBehavior, Side as SdkSide};
use solana_pubkey::Pubkey;

#[test]
fn addresses_match_the_sdk() {
    assert_eq!(margin_call_guard::phoenix::PHOENIX_ID, PROD_PHOENIX_PROGRAM_ID.to_bytes());
    assert_eq!(margin_call_guard::phoenix::LOG_AUTHORITY, PROD_PHOENIX_LOG_AUTHORITY.to_bytes());
    assert_eq!(margin_call_guard::phoenix::GLOBAL_CONFIG, PROD_PHOENIX_GLOBAL_CONFIGURATION.to_bytes());
    assert_eq!(margin_call_guard::hawkeye::HAWKEYE_ID, HAWKEYE_PROGRAM_ID.to_bytes());
    assert_eq!(margin_call_guard::ID, margin_call_sim::guard::GUARD_PROGRAM.to_bytes());
}

#[test]
fn the_order_is_byte_for_byte_what_the_sdk_would_send() {
    for (side, sdk_side) in [(Side::Ask, SdkSide::Ask), (Side::Bid, SdkSide::Bid)] {
        let key = Pubkey::new_unique;
        let sdk = create_place_market_order_ix(
            MarketOrderParams::builder()
                .trader(key())
                .trader_account(key())
                .perp_asset_map(key())
                .orderbook(key())
                .spline_collection(key())
                .global_trader_index(vec![key()])
                .active_trader_buffer(vec![key()])
                .side(sdk_side)
                .price_in_ticks(6_631)
                .num_base_lots(2_800)
                .min_base_lots_to_fill(0)
                .self_trade_behavior(SelfTradeBehavior::CancelProvide)
                .order_flags(OrderFlags::ReduceOnly)
                .client_order_id(0)
                .symbol("SOL")
                .build()
                .expect("order params"),
        )
        .expect("order instruction");
        let ours = ReduceOrder { side, lots: 2_800, limit_ticks: 6_631 }.encode();
        assert_eq!(ours.as_slice(), sdk.data.as_slice(), "{side:?}");
    }
}

#[test]
fn the_views_are_byte_for_byte_what_the_sdk_would_ask() {
    let accounts = || HawkeyeTraderViewAccounts {
        phoenix_program_id: PROD_PHOENIX_PROGRAM_ID,
        global_config: PROD_PHOENIX_GLOBAL_CONFIGURATION,
        global_trader_index: vec![Pubkey::new_unique()],
        active_trader_buffer: vec![Pubkey::new_unique()],
        perp_asset_map: Pubkey::new_unique(),
        trader: Pubkey::new_unique(),
    };
    let asset = create_hawkeye_view_margin_for_asset_ix(accounts(), 7);
    let liquidation = create_hawkeye_view_liquidation_price_ix(accounts(), 7);
    assert_eq!(view_data(VIEW_MARGIN_FOR_ASSET, 7).as_slice(), asset.data.as_slice());
    assert_eq!(view_data(VIEW_LIQUIDATION_PRICE, 7).as_slice(), liquidation.data.as_slice());
}

#[test]
fn the_guard_account_matches_the_spec() {
    let guard = Guard {
        owner: [1; 32],
        trader_account: [2; 32],
        settings: Settings {
            operator: [3; 32],
            call_line_bps: 500,
            act_line_bps: 200,
            backstop_cut_bps: 5_000,
            max_slippage_bps: 100,
            flags: 1,
        },
        actions: 0x0102_0304_0506_0708,
        last_action_slot: 478_000_001,
        hold_until_slot: 478_009_000,
        bump: 254,
    };
    let bytes = guard.encode();
    assert_eq!(Guard::decode(&bytes), Ok(guard));

    let read = GuardAccount::read(&bytes).expect("the spec's offsets find every field");
    assert_eq!(read.owner.to_bytes(), guard.owner);
    assert_eq!(read.trader_account.to_bytes(), guard.trader_account);
    assert_eq!(read.settings.operator.to_bytes(), guard.settings.operator);
    assert_eq!(read.settings.call_line_bps, guard.settings.call_line_bps);
    assert_eq!(read.settings.act_line_bps, guard.settings.act_line_bps);
    assert_eq!(read.settings.backstop_cut_bps, guard.settings.backstop_cut_bps);
    assert_eq!(read.settings.max_slippage_bps, guard.settings.max_slippage_bps);
    assert_eq!(read.settings.flags, guard.settings.flags);
    assert_eq!(read.actions, guard.actions);
    assert_eq!(read.last_action_slot, guard.last_action_slot);
    assert_eq!(read.hold_until_slot, guard.hold_until_slot);
    assert_eq!(read.bump, guard.bump);

    assert_eq!(Guard::decode(&bytes[..143]), Err(GuardError::BadGuard));
    assert_eq!(Guard::decode(&[0; 144]), Err(GuardError::BadGuard));
}

#[test]
fn error_codes_match_the_spec() {
    use GuardError::*;
    let in_spec_order = [
        BadInstruction, WrongAccounts, MissingSignature, WrongProgram, NotPhoenix, NotTraderOwner,
        BadGuard, AlreadyArmed, NotOwner, NotOperator, BadSettings, StaleActions, BadCut,
        NotInDanger, BackstopOff, OnHold, TooSoon, HoldTooLong, NoPosition, BadView, WrongMarket,
        NotReduced, Overflow, PositionChanged,
    ];
    for (n, error) in (1..).zip(in_spec_order) {
        assert_eq!(error as u32, ERROR_BASE + n, "{error:?}");
    }
}

#[test]
fn distance_is_rounded_down_and_never_mistaken_for_no_price() {
    // Long at 66.73 with liquidation at 63.68: 4.5706% away.
    assert_eq!(distance_bps(1, 6_368, 6_673), Ok(457));
    // Short: the liquidation price is above the mark.
    assert_eq!(distance_bps(1, 7_000, 6_673), Ok(490));
    assert_eq!(distance_bps(2, 6_368, 6_000), Ok(0), "already liquidatable");
    assert_eq!(distance_bps(0, 0, 6_673), Ok(NO_LIQUIDATION_PRICE), "no position");
    assert_eq!(distance_bps(3, 0, 6_673), Ok(NO_LIQUIDATION_PRICE), "no price in bounds");
    assert_eq!(distance_bps(1, u64::MAX / 20_000, 1), Ok(NO_LIQUIDATION_PRICE - 1), "very far");
    assert_eq!(distance_bps(1, 6_368, 0), Err(GuardError::Overflow), "no mark price");
}

#[test]
fn a_cut_takes_the_other_side_rounds_up_and_stays_inside_the_position() {
    let sizes = [1_i64, 2, 3, 7, 99, 100, 101, 5_600, 12_345, 9_999_999];
    for lots in sizes.into_iter().flat_map(|size| [size, -size]) {
        for cut_bps in [1_u16, 10, 3_333, 5_000, 9_999, 10_000] {
            for slippage_bps in [10_u16, 100, 500] {
                for mark_ticks in [1_u64, 99, 6_673, 100_000] {
                    let position = Position { lots, mark_ticks, distance_bps: 0 };
                    let order = position.reduce_order(cut_bps, slippage_bps).expect("order");
                    check_order(lots, cut_bps, slippage_bps, mark_ticks, &order);
                }
            }
        }
    }
    let flat = Position { lots: 0, mark_ticks: 6_673, distance_bps: 0 };
    assert_eq!(flat.reduce_order(5_000, 100), Err(GuardError::NoPosition));
}

fn check_order(lots: i64, cut_bps: u16, slippage_bps: u16, mark: u64, order: &ReduceOrder) {
    let size = u128::from(lots.unsigned_abs());
    let wanted = (size * u128::from(cut_bps)).div_ceil(10_000);
    assert_eq!(u128::from(order.lots), wanted, "{lots} lots cut by {cut_bps}");
    assert!((1..=size).contains(&wanted));

    let (limit, mark, slippage) = (u128::from(order.limit_ticks), u128::from(mark), u128::from(slippage_bps));
    if lots > 0 {
        assert_eq!(order.side, Side::Ask, "a long is cut by selling");
        assert!(limit <= mark && limit * 10_000 >= mark * (10_000 - slippage), "sell limit {limit} at {mark}");
    } else {
        assert_eq!(order.side, Side::Bid, "a short is cut by buying");
        assert!(limit >= mark && limit * 10_000 <= mark * (10_000 + slippage), "buy limit {limit} at {mark}");
    }
}

#[test]
fn only_a_smaller_position_on_the_same_side_counts_as_a_cut() {
    let position = |lots| Position { lots, mark_ticks: 1, distance_bps: 0 };
    for was in -6_i64..=6 {
        for now in -6_i64..=6 {
            let same_side = was.signum() == now.signum() || now == 0;
            let smaller = now.abs() < was.abs();
            assert_eq!(position(now).is_smaller_than(&position(was)), same_side && smaller, "{was} -> {now}");
        }
    }
}

#[test]
fn only_the_agreed_side_and_size_may_be_cut() {
    for agreed in -6_i64..=6 {
        for lots in -6_i64..=6 {
            let position = Position { lots, mark_ticks: 1, distance_bps: 0 };
            let same_side = lots == 0 || lots.signum() == agreed.signum();
            assert_eq!(position.is_within(agreed), same_side && lots.abs() <= agreed.abs(), "{agreed} -> {lots}");
        }
    }
    for (lots, agreed) in [(i64::MIN, i64::MIN), (i64::MAX, i64::MAX)] {
        assert!(Position { lots, mark_ticks: 1, distance_bps: 0 }.is_within(agreed));
    }
}

#[test]
fn settings_stay_inside_the_bounds() {
    let good = Settings {
        operator: [9; 32],
        call_line_bps: 500,
        act_line_bps: 200,
        backstop_cut_bps: 5_000,
        max_slippage_bps: 100,
        flags: 0,
    };
    let allowed = [
        good,
        Settings { act_line_bps: 1, call_line_bps: 2, ..good },
        Settings { act_line_bps: 4_999, call_line_bps: 5_000, ..good },
        Settings { backstop_cut_bps: 0, ..good },
        Settings { backstop_cut_bps: 10_000, ..good },
        Settings { max_slippage_bps: 10, ..good },
        Settings { max_slippage_bps: 500, flags: 1, ..good },
    ];
    let refused = [
        Settings { act_line_bps: 0, ..good },
        Settings { act_line_bps: 500, ..good },
        Settings { act_line_bps: 600, ..good },
        Settings { call_line_bps: 5_001, ..good },
        Settings { backstop_cut_bps: 10_001, ..good },
        Settings { max_slippage_bps: 9, ..good },
        Settings { max_slippage_bps: 501, ..good },
        Settings { flags: 2, ..good },
        Settings { flags: 255, ..good },
    ];
    for settings in allowed {
        assert_eq!(settings.check(), Ok(()), "{settings:?}");
    }
    for settings in refused {
        assert_eq!(settings.check(), Err(GuardError::BadSettings), "{settings:?}");
    }
}
