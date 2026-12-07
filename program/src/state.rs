//! The guard account: one PDA per Phoenix trader account, 144 bytes, little-endian.

use pinocchio::{
    ProgramResult,
    account_info::AccountInfo,
    program_error::ProgramError,
    pubkey::Pubkey,
};

use crate::{bytes::Fields, error::GuardError};

pub const GUARD_LEN: usize = 144;
pub const MAGIC: [u8; 8] = *b"MCGUARD1";

/// Flag bit 0: the operator may also shrink a position that isn't in danger.
pub const ANYTIME: u8 = 1;

pub const MAX_CALL_LINE_BPS: u16 = 5_000;
pub const MIN_SLIPPAGE_BPS: u16 = 10;
pub const MAX_SLIPPAGE_BPS: u16 = 500;
pub const MAX_CUT_BPS: u16 = 10_000;

/// What the owner chooses. Only Arm and Update can change it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Settings {
    pub operator: Pubkey,
    pub call_line_bps: u16,
    pub act_line_bps: u16,
    pub backstop_cut_bps: u16,
    pub max_slippage_bps: u16,
    pub flags: u8,
}

impl Settings {
    pub fn check(&self) -> Result<(), GuardError> {
        let lines = self.act_line_bps > 0
            && self.act_line_bps < self.call_line_bps
            && self.call_line_bps <= MAX_CALL_LINE_BPS;
        let order = self.backstop_cut_bps <= MAX_CUT_BPS
            && self.max_slippage_bps >= MIN_SLIPPAGE_BPS
            && self.max_slippage_bps <= MAX_SLIPPAGE_BPS;
        let flags = self.flags & !ANYTIME == 0;
        if lines && order && flags { Ok(()) } else { Err(GuardError::BadSettings) }
    }

    pub fn anytime(&self) -> bool {
        self.flags & ANYTIME != 0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Guard {
    pub owner: Pubkey,
    pub trader_account: Pubkey,
    pub settings: Settings,
    /// Goes up by one on every cut, hold and backstop.
    pub actions: u64,
    pub last_action_slot: u64,
    pub hold_until_slot: u64,
    pub bump: u8,
}

impl Guard {
    /// The fields are read in account order, so this is the layout table in code.
    pub fn decode(data: &[u8]) -> Result<Self, GuardError> {
        let mut fields = Fields::new(data, GuardError::BadGuard);
        if fields.take()? != MAGIC {
            return Err(GuardError::BadGuard);
        }
        let owner = fields.take()?;
        let trader_account = fields.take()?;
        let operator = fields.take()?;
        let actions = fields.u64()?;
        let last_action_slot = fields.u64()?;
        let hold_until_slot = fields.u64()?;
        let settings = Settings {
            operator,
            call_line_bps: fields.u16()?,
            act_line_bps: fields.u16()?,
            backstop_cut_bps: fields.u16()?,
            max_slippage_bps: fields.u16()?,
            flags: fields.u8()?,
        };
        let bump = fields.u8()?;
        let _padding: [u8; 6] = fields.take()?;
        fields.end()?;
        Ok(Self { owner, trader_account, settings, actions, last_action_slot, hold_until_slot, bump })
    }

    pub fn encode(&self) -> [u8; GUARD_LEN] {
        let mut data = [0; GUARD_LEN];
        data[0..8].copy_from_slice(&MAGIC);
        data[8..40].copy_from_slice(&self.owner);
        data[40..72].copy_from_slice(&self.trader_account);
        data[72..104].copy_from_slice(&self.settings.operator);
        data[104..112].copy_from_slice(&self.actions.to_le_bytes());
        data[112..120].copy_from_slice(&self.last_action_slot.to_le_bytes());
        data[120..128].copy_from_slice(&self.hold_until_slot.to_le_bytes());
        data[128..130].copy_from_slice(&self.settings.call_line_bps.to_le_bytes());
        data[130..132].copy_from_slice(&self.settings.act_line_bps.to_le_bytes());
        data[132..134].copy_from_slice(&self.settings.backstop_cut_bps.to_le_bytes());
        data[134..136].copy_from_slice(&self.settings.max_slippage_bps.to_le_bytes());
        data[136] = self.settings.flags;
        data[137] = self.bump;
        data
    }

    /// Reads a guard that this program created. Only Arm writes new guards, always at the PDA, so an account we own
    /// with the right length and magic is a real guard.
    pub fn load(account: &AccountInfo, program_id: &Pubkey) -> Result<Self, ProgramError> {
        if !account.is_owned_by(program_id) {
            return Err(GuardError::BadGuard.into());
        }
        let data = account.try_borrow_data()?;
        Ok(Self::decode(&data)?)
    }

    pub fn store(&self, account: &AccountInfo) -> ProgramResult {
        let mut data = account.try_borrow_mut_data()?;
        let data: &mut [u8; GUARD_LEN] =
            (&mut data[..]).try_into().map_err(|_| GuardError::BadGuard)?;
        *data = self.encode();
        Ok(())
    }

    /// Refuses a caller that looked at the guard before someone else acted on it.
    pub fn expect_actions(&self, expected: u64) -> Result<(), GuardError> {
        if self.actions == expected { Ok(()) } else { Err(GuardError::StaleActions) }
    }

    pub fn record_action(&mut self, slot: u64) -> Result<(), GuardError> {
        self.actions = self.actions.checked_add(1).ok_or(GuardError::Overflow)?;
        self.last_action_slot = slot;
        Ok(())
    }
}
