//! # Margin Call guard
//!
//! Phoenix lets every trader account name one `position_authority`: a key that can trade the account but can't
//! deposit, withdraw or hand the account to anyone else. An owner points it at a guard PDA of this program. The
//! program can then sign Phoenix orders for the account, and it only ever signs orders that shrink a position.
//!
//! | Tag | Instruction | Who | What |
//! |---|---|---|---|
//! | 0 | Arm | owner | creates the guard with its settings |
//! | 1 | Update | owner | changes the settings |
//! | 2 | Cut | operator | shrinks a position inside the call line, after a phone call |
//! | 3 | Hold | operator | pauses the backstop |
//! | 4 | Backstop | anyone | shrinks a position inside the act line, if nobody picked up |
//! | 5 | Disarm | owner | closes the guard |
//!
//! Accounts, data layouts and errors are in `docs/SPEC.md`.

#![no_std]

#[cfg(not(target_os = "solana"))]
extern crate std;

mod admin;
pub mod args;
mod bytes;
mod cpi;
pub mod cut;
pub mod error;
pub mod event;
pub mod hawkeye;
pub mod hold;
mod market;
pub mod phoenix;
pub mod state;

use pinocchio::{ProgramResult, account_info::AccountInfo, pubkey::Pubkey};

use crate::{
    error::GuardError,
    market::{FIXED_ACCOUNTS, MAX_INDEX_ACCOUNTS},
};

pinocchio_pubkey::declare_id!("RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4");

/// A guard lives at the PDA `["guard", trader_account]`.
pub const GUARD_SEED: &[u8] = b"guard";

pub const MAX_ACCOUNTS: usize = FIXED_ACCOUNTS + MAX_INDEX_ACCOUNTS;

pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    data: &[u8],
) -> ProgramResult {
    let (tag, data) = data.split_first().ok_or(GuardError::BadInstruction)?;
    match *tag {
        args::ARM => admin::arm(program_id, accounts, data),
        args::UPDATE => admin::update(program_id, accounts, data),
        args::CUT => cut::cut(program_id, accounts, data),
        args::HOLD => hold::hold(program_id, accounts, data),
        args::BACKSTOP => cut::backstop(program_id, accounts, data),
        args::DISARM => admin::disarm(program_id, accounts, data),
        _ => Err(GuardError::BadInstruction.into()),
    }
}

#[cfg(target_os = "solana")]
mod entrypoint {
    pinocchio::program_entrypoint!(crate::process_instruction, { crate::MAX_ACCOUNTS });
    pinocchio::no_allocator!();
    pinocchio::nostd_panic_handler!();
}
