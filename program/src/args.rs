//! Instruction data: a 1-byte tag, then fixed little-endian fields. Missing or extra bytes are an error.

use crate::{
    bytes::Fields,
    error::GuardError,
    state::{MAX_CUT_BPS, Settings},
};

pub const ARM: u8 = 0;
pub const UPDATE: u8 = 1;
pub const CUT: u8 = 2;
pub const HOLD: u8 = 3;
pub const BACKSTOP: u8 = 4;
pub const DISARM: u8 = 5;

/// How many trader index and trader buffer accounts follow the fixed ones.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct IndexCounts {
    pub global_trader_index: u8,
    pub active_trader_buffer: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CutArgs {
    pub asset_id: u32,
    pub cut_bps: u16,
    pub expected_actions: u64,
    /// The position the owner agreed to cut, negative for a short. A larger or opposite one is refused.
    pub agreed_lots: i64,
    pub indexes: IndexCounts,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BackstopArgs {
    pub asset_id: u32,
    pub expected_actions: u64,
    pub indexes: IndexCounts,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HoldArgs {
    pub slots: u32,
    pub expected_actions: u64,
}

/// Arm and Update carry the same settings, checked here against the same bounds.
pub fn settings(data: &[u8]) -> Result<Settings, GuardError> {
    let mut fields = Fields::new(data, GuardError::BadInstruction);
    let settings = Settings {
        operator: fields.take()?,
        call_line_bps: fields.u16()?,
        act_line_bps: fields.u16()?,
        backstop_cut_bps: fields.u16()?,
        max_slippage_bps: fields.u16()?,
        flags: fields.u8()?,
    };
    fields.end()?;
    settings.check()?;
    Ok(settings)
}

pub fn cut(data: &[u8]) -> Result<CutArgs, GuardError> {
    let mut fields = Fields::new(data, GuardError::BadInstruction);
    let args = CutArgs {
        asset_id: fields.u32()?,
        cut_bps: fields.u16()?,
        expected_actions: fields.u64()?,
        agreed_lots: fields.i64()?,
        indexes: index_counts(&mut fields)?,
    };
    fields.end()?;
    if args.cut_bps == 0 || args.cut_bps > MAX_CUT_BPS {
        return Err(GuardError::BadCut);
    }
    Ok(args)
}

pub fn backstop(data: &[u8]) -> Result<BackstopArgs, GuardError> {
    let mut fields = Fields::new(data, GuardError::BadInstruction);
    let args = BackstopArgs {
        asset_id: fields.u32()?,
        expected_actions: fields.u64()?,
        indexes: index_counts(&mut fields)?,
    };
    fields.end()?;
    Ok(args)
}

fn index_counts(fields: &mut Fields) -> Result<IndexCounts, GuardError> {
    Ok(IndexCounts { global_trader_index: fields.u8()?, active_trader_buffer: fields.u8()? })
}

pub fn hold(data: &[u8]) -> Result<HoldArgs, GuardError> {
    let mut fields = Fields::new(data, GuardError::BadInstruction);
    let args = HoldArgs { slots: fields.u32()?, expected_actions: fields.u64()? };
    fields.end()?;
    Ok(args)
}

pub fn none(data: &[u8]) -> Result<(), GuardError> {
    Fields::new(data, GuardError::BadInstruction).end()
}
