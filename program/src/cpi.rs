//! One path for every call into another program, so its account checks exist once in the binary.

use pinocchio::{
    ProgramResult,
    account_info::AccountInfo,
    cpi::invoke_signed_with_bounds,
    instruction::{AccountMeta, Instruction, Signer},
    pubkey::Pubkey,
};

use crate::{error::GuardError, market::MAX_INDEX_ACCOUNTS};

/// Phoenix's market order is the longest call: 8 fixed accounts plus the index accounts.
pub const MAX_CPI_ACCOUNTS: usize = 8 + MAX_INDEX_ACCOUNTS;

#[derive(Clone, Copy)]
pub enum Access {
    Read,
    Write,
    Sign,
    WriteSign,
}

/// Accounts for one call, in the order the called program expects.
pub struct CpiAccounts<'a> {
    metas: [AccountMeta<'a>; MAX_CPI_ACCOUNTS],
    infos: [&'a AccountInfo; MAX_CPI_ACCOUNTS],
    len: usize,
}

impl<'a> CpiAccounts<'a> {
    pub fn new(first: &'a AccountInfo, access: Access) -> Result<Self, GuardError> {
        let mut accounts = Self {
            metas: core::array::from_fn(|_| AccountMeta::readonly(first.key())),
            infos: [first; MAX_CPI_ACCOUNTS],
            len: 0,
        };
        accounts.push(first, access)?;
        Ok(accounts)
    }

    pub fn push(&mut self, account: &'a AccountInfo, access: Access) -> Result<(), GuardError> {
        let (Some(meta), Some(info)) =
            (self.metas.get_mut(self.len), self.infos.get_mut(self.len))
        else {
            return Err(GuardError::WrongAccounts);
        };
        *meta = match access {
            Access::Read => AccountMeta::readonly(account.key()),
            Access::Write => AccountMeta::writable(account.key()),
            Access::Sign => AccountMeta::readonly_signer(account.key()),
            Access::WriteSign => AccountMeta::writable_signer(account.key()),
        };
        *info = account;
        self.len += 1;
        Ok(())
    }

    #[inline(never)]
    pub fn invoke(&self, program: &Pubkey, data: &[u8], signers: &[Signer]) -> ProgramResult {
        // `push` never lets `len` pass the arrays; saying so keeps a panic path out of the binary.
        let len = self.len.min(MAX_CPI_ACCOUNTS);
        invoke_signed_with_bounds::<MAX_CPI_ACCOUNTS>(
            &Instruction { program_id: program, accounts: &self.metas[..len], data },
            &self.infos[..len],
            signers,
        )
    }
}
