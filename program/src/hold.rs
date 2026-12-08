//! Hold: the owner said "not now" on the phone, so the operator pauses the backstop for a while.

use pinocchio::{
    ProgramResult,
    account_info::AccountInfo,
    pubkey::Pubkey,
    sysvars::{Sysvar, clock::Clock},
};

use crate::{args, error::GuardError, state::Guard};

/// About half an hour at the 213 ms a slot took in December 2026, and an hour at the 400 ms before.
pub const MAX_HOLD_SLOTS: u32 = 9_000;

pub fn hold(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let args = args::hold(data)?;
    if args.slots > MAX_HOLD_SLOTS {
        return Err(GuardError::HoldTooLong.into());
    }
    let [operator, guard_account] = accounts else {
        return Err(GuardError::WrongAccounts.into());
    };
    if !operator.is_signer() {
        return Err(GuardError::MissingSignature.into());
    }
    let mut guard = Guard::load(guard_account, program_id)?;
    if &guard.settings.operator != operator.key() {
        return Err(GuardError::NotOperator.into());
    }
    guard.expect_actions(args.expected_actions)?;

    let slot = Clock::get()?.slot;
    guard.hold_until_slot = slot.checked_add(u64::from(args.slots)).ok_or(GuardError::Overflow)?;
    guard.record_action(slot)?;
    guard.store(guard_account)
}
