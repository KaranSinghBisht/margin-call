//! Cut and Backstop, the two ways a position gets smaller. Both read the position and its distance from liquidation
//! on-chain, send one reduce-only order, and then prove the position shrank. Size, side and price never come from
//! the caller.

use pinocchio::{
    ProgramResult,
    account_info::AccountInfo,
    program_error::ProgramError,
    pubkey::Pubkey,
    sysvars::{Sysvar, clock::Clock},
};

use crate::{
    args::{self, IndexCounts},
    error::GuardError,
    event,
    hawkeye::{view_asset, view_distance_bps},
    market::MarketAccounts,
    phoenix::{ReduceOrder, Side},
    state::{Guard, MAX_CUT_BPS},
};

/// The backstop waits this long after any action, so each cut shows up in the price before the next one.
pub const BACKSTOP_COOLDOWN_SLOTS: u64 = 25;

const BPS: u64 = MAX_CUT_BPS as u64;

/// The operator cuts, after a phone call. Allowed once the position is inside the call line, or any time if the
/// owner set `ANYTIME`. The share was agreed for one position, so it doesn't apply to a larger or opposite one.
pub fn cut(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let args = args::cut(data)?;
    let mut call = Call::open(program_id, accounts, args.indexes, args.asset_id)?;
    let settings = call.guard.settings;
    if &settings.operator != call.caller.key() {
        return Err(GuardError::NotOperator.into());
    }
    call.guard.expect_actions(args.expected_actions)?;

    let position = call.read_position()?;
    if position.distance_bps > u32::from(settings.call_line_bps) && !settings.anytime() {
        return Err(GuardError::NotInDanger.into());
    }
    if !position.is_within(args.agreed_lots) {
        return Err(GuardError::PositionChanged.into());
    }
    call.shrink(args::CUT, &position, args.cut_bps)
}

/// Anyone may run the backstop once the position is inside the act line, unless the owner turned it off or the
/// operator put it on hold.
pub fn backstop(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let args = args::backstop(data)?;
    let mut call = Call::open(program_id, accounts, args.indexes, args.asset_id)?;
    let Guard { settings, hold_until_slot, last_action_slot, .. } = call.guard;
    if settings.backstop_cut_bps == 0 {
        return Err(GuardError::BackstopOff.into());
    }
    call.guard.expect_actions(args.expected_actions)?;
    if call.slot <= hold_until_slot {
        return Err(GuardError::OnHold.into());
    }
    if call.slot < last_action_slot.saturating_add(BACKSTOP_COOLDOWN_SLOTS) {
        return Err(GuardError::TooSoon.into());
    }

    let position = call.read_position()?;
    if position.distance_bps > u32::from(settings.act_line_bps) {
        return Err(GuardError::NotInDanger.into());
    }
    call.shrink(args::BACKSTOP, &position, settings.backstop_cut_bps)
}

struct Call<'a> {
    caller: &'a AccountInfo,
    guard_account: &'a AccountInfo,
    guard: Guard,
    market: MarketAccounts<'a>,
    asset_id: u32,
    slot: u64,
}

impl<'a> Call<'a> {
    /// Checks everything that doesn't need a price: accounts, programs, and that the guard belongs to this trader.
    fn open(
        program_id: &Pubkey,
        accounts: &'a [AccountInfo],
        indexes: IndexCounts,
        asset_id: u32,
    ) -> Result<Self, ProgramError> {
        let (caller, guard_account, market) = MarketAccounts::split(accounts, indexes)?;
        if !caller.is_signer() {
            return Err(GuardError::MissingSignature.into());
        }
        let guard = Guard::load(guard_account, program_id)?;
        if &guard.trader_account != market.trader.key() {
            return Err(GuardError::BadGuard.into());
        }
        market.check(asset_id)?;
        let slot = Clock::get()?.slot;
        Ok(Self { caller, guard_account, guard, market, asset_id, slot })
    }

    fn read_position(&self) -> Result<Position, ProgramError> {
        let distance_bps = view_distance_bps(&self.market, self.asset_id)?;
        let asset = view_asset(&self.market, self.asset_id)?;
        Ok(Position { lots: asset.lots, mark_ticks: asset.mark_ticks, distance_bps })
    }

    fn shrink(&mut self, tag: u8, before: &Position, cut_bps: u16) -> ProgramResult {
        let order = before.reduce_order(cut_bps, self.guard.settings.max_slippage_bps)?;
        self.guard.record_action(self.slot)?;
        self.guard.store(self.guard_account)?;
        order.send(&self.market, self.guard_account, self.guard.bump)?;

        let after = self.read_position()?;
        if !after.is_smaller_than(before) {
            return Err(GuardError::NotReduced.into());
        }
        event::log_cut(tag, self.asset_id, before, &after, self.guard.actions);
        Ok(())
    }
}

/// One position as Phoenix sees it right now.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Position {
    /// Positive for a long, negative for a short.
    pub lots: i64,
    pub mark_ticks: u64,
    pub distance_bps: u32,
}

impl Position {
    /// The order that shrinks this position by `cut_bps`, rounded up to a whole lot, no worse than `slippage_bps`
    /// from the mark. The limit rounds towards the mark, so the bound is never looser than the owner asked for.
    pub fn reduce_order(&self, cut_bps: u16, slippage_bps: u16) -> Result<ReduceOrder, GuardError> {
        let size = self.lots.unsigned_abs();
        if size == 0 {
            return Err(GuardError::NoPosition);
        }
        if self.mark_ticks == 0 {
            return Err(GuardError::BadView);
        }
        let lots = scaled(size, u64::from(cut_bps))?.div_ceil(BPS).min(size);
        let slippage = u64::from(slippage_bps);
        let (side, limit_ticks) = if self.lots > 0 {
            let floor = BPS.checked_sub(slippage).ok_or(GuardError::Overflow)?;
            (Side::Ask, scaled(self.mark_ticks, floor)?.div_ceil(BPS))
        } else {
            (Side::Bid, scaled(self.mark_ticks, BPS + slippage)? / BPS)
        };
        Ok(ReduceOrder { side, lots, limit_ticks })
    }

    /// On the same side as `agreed` and no larger, so a share of it is never more than was agreed.
    pub fn is_within(&self, agreed: i64) -> bool {
        let (from, to) = if agreed < 0 { (agreed, 0) } else { (0, agreed) };
        (from..=to).contains(&self.lots)
    }

    /// Smaller, and still on the same side (or closed).
    pub fn is_smaller_than(&self, before: &Position) -> bool {
        let (now, was) = (self.lots, before.lots);
        (was > 0 && 0 <= now && now < was) || (was < 0 && was < now && now <= 0)
    }
}

fn scaled(value: u64, bps: u64) -> Result<u64, GuardError> {
    value.checked_mul(bps).ok_or(GuardError::Overflow)
}
