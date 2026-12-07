//! Arm, Update and Disarm: only the owner of the Phoenix trader account can create, change or remove its guard.

use pinocchio::{
    ProgramResult,
    account_info::AccountInfo,
    instruction::{Seed, Signer},
    program_error::ProgramError,
    pubkey::{Pubkey, try_find_program_address},
    sysvars::{
        Sysvar,
        rent::{ACCOUNT_STORAGE_OVERHEAD, Rent},
    },
};

use crate::{
    GUARD_SEED,
    args,
    cpi::{Access, CpiAccounts},
    error::GuardError,
    phoenix::check_trader_owner,
    state::{GUARD_LEN, Guard},
};

const SYSTEM_ID: Pubkey = [0; 32];
const TRANSFER: u8 = 2;
const ALLOCATE: u8 = 8;
const ASSIGN: u8 = 1;

const TWO_YEARS: u64 = 2f64.to_bits();
const ONE: u64 = 1f64.to_bits();

pub fn arm(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let settings = args::settings(data)?;
    let [owner, guard_account, trader, system_program] = accounts else {
        return Err(GuardError::WrongAccounts.into());
    };
    if !owner.is_signer() {
        return Err(GuardError::MissingSignature.into());
    }
    if system_program.key() != &SYSTEM_ID {
        return Err(GuardError::WrongProgram.into());
    }
    check_trader_owner(trader, owner.key())?;

    let (guard_key, bump) = try_find_program_address(&[GUARD_SEED, trader.key()], program_id)
        .ok_or(GuardError::BadGuard)?;
    if guard_account.key() != &guard_key {
        return Err(GuardError::BadGuard.into());
    }
    if !guard_account.data_is_empty() || !guard_account.is_owned_by(&SYSTEM_ID) {
        return Err(GuardError::AlreadyArmed.into());
    }
    create_guard(program_id, owner, guard_account, trader.key(), bump)?;

    Guard {
        owner: *owner.key(),
        trader_account: *trader.key(),
        settings,
        actions: 0,
        last_action_slot: 0,
        hold_until_slot: 0,
        bump,
    }
    .store(guard_account)
}

pub fn update(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let settings = args::settings(data)?;
    let (_, guard_account, mut guard) = owned_guard(program_id, accounts)?;
    guard.settings = settings;
    guard.store(guard_account)
}

/// Closes the guard and returns its rent. The owner should also take Phoenix's position authority back, but without
/// a guard account this program can't sign for the trader account anyway.
pub fn disarm(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    args::none(data)?;
    let (owner, guard_account, _) = owned_guard(program_id, accounts)?;
    let balance = owner
        .lamports()
        .checked_add(guard_account.lamports())
        .ok_or(GuardError::Overflow)?;
    *owner.try_borrow_mut_lamports()? = balance;
    *guard_account.try_borrow_mut_lamports()? = 0;
    guard_account.close()
}

/// The accounts of Update and Disarm: the owner, who must sign, and their guard.
fn owned_guard<'a>(
    program_id: &Pubkey,
    accounts: &'a [AccountInfo],
) -> Result<(&'a AccountInfo, &'a AccountInfo, Guard), ProgramError> {
    let [owner, guard_account] = accounts else {
        return Err(GuardError::WrongAccounts.into());
    };
    if !owner.is_signer() {
        return Err(GuardError::MissingSignature.into());
    }
    let guard = Guard::load(guard_account, program_id)?;
    if &guard.owner != owner.key() {
        return Err(GuardError::NotOwner.into());
    }
    Ok((owner, guard_account, guard))
}

/// Anyone can send lamports to the PDA before it exists, and CreateAccount refuses an address that already holds
/// some. Funding, allocating and assigning separately works either way.
fn create_guard(
    program_id: &Pubkey,
    owner: &AccountInfo,
    guard: &AccountInfo,
    trader: &Pubkey,
    bump: u8,
) -> ProgramResult {
    let missing = rent_exempt_minimum()?.saturating_sub(guard.lamports());
    if missing > 0 {
        let mut accounts = CpiAccounts::new(owner, Access::WriteSign)?;
        accounts.push(guard, Access::Write)?;
        accounts.invoke(&SYSTEM_ID, &system_amount(TRANSFER, missing), &[])?;
    }

    let bump = [bump];
    let seeds = [Seed::from(GUARD_SEED), Seed::from(trader), Seed::from(&bump)];
    let signer = [Signer::from(&seeds)];
    let accounts = CpiAccounts::new(guard, Access::WriteSign)?;
    accounts.invoke(&SYSTEM_ID, &system_amount(ALLOCATE, GUARD_LEN as u64), &signer)?;
    let mut assign = [0; 36];
    assign[0] = ASSIGN;
    assign[4..].copy_from_slice(program_id);
    accounts.invoke(&SYSTEM_ID, &assign, &signer)
}

/// System program instruction data: a u32 tag, then one u64.
fn system_amount(tag: u8, amount: u64) -> [u8; 12] {
    let mut data = [0; 12];
    data[0] = tag;
    data[4..].copy_from_slice(&amount.to_le_bytes());
    data
}

/// Rent for a guard account, without floating point. Solana stores the exemption period as an f64, but it has only
/// been 2.0, or 1.0 once SIMD-0194 folds it into the per-byte price.
#[allow(deprecated)]
fn rent_exempt_minimum() -> Result<u64, ProgramError> {
    let rent = Rent::get()?;
    let periods = match rent.exemption_threshold.to_bits() {
        TWO_YEARS => 2,
        ONE => 1,
        _ => return Err(ProgramError::UnsupportedSysvar),
    };
    let lamports = (ACCOUNT_STORAGE_OVERHEAD + GUARD_LEN as u64)
        .checked_mul(rent.lamports_per_byte_year)
        .and_then(|lamports| lamports.checked_mul(periods))
        .ok_or(GuardError::Overflow)?;
    Ok(lamports)
}
