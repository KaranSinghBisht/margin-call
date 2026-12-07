//! Hawkeye, Phoenix's read-only view program. It answers through return data, which is read right after each call
//! and checked to come from Hawkeye, for the market that was asked about.

use pinocchio::{cpi::get_return_data, program_error::ProgramError, pubkey::Pubkey};
use pinocchio_pubkey::pubkey;

use crate::{
    cpi::{Access, CpiAccounts},
    error::GuardError,
    market::MarketAccounts,
};

pub const HAWKEYE_ID: Pubkey = pubkey!("RiSeVw3ZjNfsaXPRb4mgaqYaEEt41pNNJoDvVh7pgQj");

/// Distance of an account that has no liquidation price. It is larger than any line, so it never counts as danger.
pub const NO_LIQUIDATION_PRICE: u32 = u32::MAX;

/// First 8 bytes of sha256("global:view_margin_for_asset").
pub const VIEW_MARGIN_FOR_ASSET: [u8; 8] = [32, 18, 175, 254, 161, 237, 77, 155];
/// First 8 bytes of sha256("global:view_liquidation_price").
pub const VIEW_LIQUIDATION_PRICE: [u8; 8] = [249, 201, 188, 96, 44, 104, 68, 20];
/// First 8 bytes of sha256("return:phoenix_hawkeye_asset").
const ASSET_MAGIC: [u8; 8] = [185, 29, 94, 40, 248, 255, 88, 219];
/// First 8 bytes of sha256("return:phoenix_hawkeye_liquidation_price").
const LIQUIDATION_MAGIC: [u8; 8] = [65, 104, 239, 96, 177, 52, 61, 210];
const RETURN_VERSION: u16 = 1;

const ASSET_RETURN_LEN: usize = 128;
const LIQUIDATION_RETURN_LEN: usize = 56;

/// Liquidation statuses: 0 no position, 1 found, 2 already liquidatable, 3 no price in bounds.
const FOUND: u8 = 1;
const ALREADY_LIQUIDATABLE: u8 = 2;

/// Size and mark price of one position. `lots` is positive for a long and negative for a short.
pub(crate) struct AssetView {
    pub lots: i64,
    pub mark_ticks: u64,
}

pub(crate) fn view_asset(market: &MarketAccounts, asset_id: u32) -> Result<AssetView, ProgramError> {
    let data = view(market, VIEW_MARGIN_FOR_ASSET, ASSET_MAGIC, ASSET_RETURN_LEN, asset_id)?;
    Ok(AssetView {
        lots: i64::from_le_bytes(field(&data, 24)?),
        mark_ticks: u64::from_le_bytes(field(&data, 40)?),
    })
}

/// Distance from the mark price to the liquidation price, in hundredths of a percent of the mark, rounded down.
pub(crate) fn view_distance_bps(market: &MarketAccounts, asset_id: u32) -> Result<u32, ProgramError> {
    let data =
        view(market, VIEW_LIQUIDATION_PRICE, LIQUIDATION_MAGIC, LIQUIDATION_RETURN_LEN, asset_id)?;
    let [status] = field(&data, 14)?;
    let liquidation = u64::from_le_bytes(field(&data, 16)?);
    let mark = u64::from_le_bytes(field(&data, 24)?);
    Ok(distance_bps(status, liquidation, mark)?)
}

pub fn distance_bps(status: u8, liquidation: u64, mark: u64) -> Result<u32, GuardError> {
    match status {
        ALREADY_LIQUIDATABLE => Ok(0),
        FOUND => {
            let bps = mark
                .abs_diff(liquidation)
                .checked_mul(10_000)
                .and_then(|scaled| scaled.checked_div(mark))
                .ok_or(GuardError::Overflow)?;
            // A short far from liquidation can be more than 100% away, but never "no price".
            Ok(u32::try_from(bps).unwrap_or(NO_LIQUIDATION_PRICE - 1).min(NO_LIQUIDATION_PRICE - 1))
        }
        _ => Ok(NO_LIQUIDATION_PRICE),
    }
}

/// Calls one per-market view and returns its answer after checking its length, who sent it, and which market it is
/// about. Shorter answers are padded with zeros to the longest one.
#[inline(never)]
fn view(
    market: &MarketAccounts,
    discriminant: [u8; 8],
    magic: [u8; 8],
    len: usize,
    asset_id: u32,
) -> Result<[u8; ASSET_RETURN_LEN], ProgramError> {
    let mut accounts = CpiAccounts::new(market.phoenix, Access::Read)?;
    accounts.push(market.global_config, Access::Read)?;
    for index in market.indexes {
        accounts.push(index, Access::Read)?;
    }
    accounts.push(market.perp_asset_map, Access::Read)?;
    accounts.push(market.trader, Access::Read)?;
    accounts.invoke(&HAWKEYE_ID, &view_data(discriminant, asset_id), &[])?;

    let answer = get_return_data().ok_or(GuardError::BadView)?;
    let bytes = answer.as_slice();
    if answer.program_id() != &HAWKEYE_ID || bytes.len() != len {
        return Err(GuardError::BadView.into());
    }
    let mut data = [0; ASSET_RETURN_LEN];
    for (to, from) in data.iter_mut().zip(bytes) {
        *to = *from;
    }
    let expected = field::<8>(&data, 0)? == magic
        && field::<4>(&data, 8)? == asset_id.to_le_bytes()
        && field::<2>(&data, 12)? == RETURN_VERSION.to_le_bytes();
    if expected { Ok(data) } else { Err(GuardError::BadView.into()) }
}

/// Every per-market view takes the same 16 bytes: which view, which market, four zero bytes.
pub fn view_data(discriminant: [u8; 8], asset_id: u32) -> [u8; 16] {
    let mut data = [0; 16];
    data[..8].copy_from_slice(&discriminant);
    data[8..12].copy_from_slice(&asset_id.to_le_bytes());
    data
}

fn field<const N: usize>(data: &[u8], offset: usize) -> Result<[u8; N], GuardError> {
    data.get(offset..)
        .and_then(|rest| rest.first_chunk())
        .copied()
        .ok_or(GuardError::BadView)
}
