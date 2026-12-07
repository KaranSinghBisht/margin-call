//! The parts of Phoenix's perps program the guard needs: its fixed addresses, the trader account header, and one
//! market order that can only shrink a position.

use pinocchio::{
    ProgramResult,
    account_info::AccountInfo,
    instruction::{Seed, Signer},
    program_error::ProgramError,
    pubkey::Pubkey,
};
use pinocchio_pubkey::pubkey;

use crate::{
    GUARD_SEED,
    cpi::{Access, CpiAccounts},
    error::GuardError,
    market::MarketAccounts,
};

pub const PHOENIX_ID: Pubkey = pubkey!("EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih");
pub const LOG_AUTHORITY: Pubkey = pubkey!("GdxfTLSsdSY37G6fZoYtdGDSfgFnbT2EmRpuePZxWShS");
pub const GLOBAL_CONFIG: Pubkey = pubkey!("2zskx2iyCvb6Stg7RBZkt1f6MrF4dpYtMG3yMvKwqtUZ");

/// First 8 bytes of sha256("account:trader"), at the start of every trader account.
const TRADER_DISCRIMINANT: [u8; 8] = [41, 97, 73, 105, 110, 214, 112, 9];
const TRADER_AUTHORITY: core::ops::Range<usize> = 56..88;
const TRADER_HEADER_LEN: usize = 224;

/// First 8 bytes of sha256("global:place_market_order").
const PLACE_MARKET_ORDER: [u8; 8] = [90, 118, 192, 252, 192, 99, 39, 145];
const IMMEDIATE_OR_CANCEL: u8 = 2;
/// If the owner has a resting order in the way, cancel it and keep filling. Aborting instead would let an old
/// limit order block the cut.
const CANCEL_PROVIDE: u8 = 1;
const REDUCE_ONLY: u8 = 128;

/// Offset of the market's asset id in an orderbook account.
const ORDERBOOK_ASSET_ID: core::ops::Range<usize> = 32..36;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    Bid = 0,
    Ask = 1,
}

/// A reduce-only market order with a worst price. Phoenix rejects it if it would open, grow or flip a position.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ReduceOrder {
    pub side: Side,
    pub lots: u64,
    pub limit_ticks: u64,
}

impl ReduceOrder {
    pub const LEN: usize = 65;

    pub fn encode(&self) -> [u8; Self::LEN] {
        let mut data = [0; Self::LEN];
        data[0..8].copy_from_slice(&PLACE_MARKET_ORDER);
        data[8] = IMMEDIATE_OR_CANCEL;
        data[9] = self.side as u8;
        data[10] = 1; // a limit price follows
        data[11..19].copy_from_slice(&self.limit_ticks.to_le_bytes());
        data[19..27].copy_from_slice(&self.lots.to_le_bytes());
        // 27: no quote budget. 28..44: no minimum fill, because a partial cut still helps.
        data[44] = CANCEL_PROVIDE;
        // 45: no match limit. 46..62: no client order id. 62: no expiry slot.
        data[63] = REDUCE_ONLY;
        // 64: leave the owner's other orders alone.
        data
    }

    /// Sends the order to Phoenix, signed by the guard PDA as the account's position authority.
    pub(crate) fn send(
        &self,
        market: &MarketAccounts,
        guard: &AccountInfo,
        bump: u8,
    ) -> ProgramResult {
        let mut accounts = CpiAccounts::new(market.phoenix, Access::Read)?;
        accounts.push(market.log_authority, Access::Read)?;
        accounts.push(market.global_config, Access::Write)?;
        accounts.push(guard, Access::Sign)?;
        accounts.push(market.trader, Access::Write)?;
        accounts.push(market.perp_asset_map, Access::Write)?;
        for index in market.indexes {
            accounts.push(index, Access::Write)?;
        }
        accounts.push(market.orderbook, Access::Write)?;
        accounts.push(market.splines, Access::Write)?;

        let bump = [bump];
        let seeds = [Seed::from(GUARD_SEED), Seed::from(market.trader.key()), Seed::from(&bump)];
        accounts.invoke(&PHOENIX_ID, &self.encode(), &[Signer::from(&seeds)])
    }
}

/// Passes only if `trader` is a Phoenix trader account owned by `owner`.
pub(crate) fn check_trader_owner(trader: &AccountInfo, owner: &Pubkey) -> Result<(), ProgramError> {
    if !trader.is_owned_by(&PHOENIX_ID) {
        return Err(GuardError::NotPhoenix.into());
    }
    let data = trader.try_borrow_data()?;
    let is_owner = data.len() >= TRADER_HEADER_LEN
        && data[..8] == TRADER_DISCRIMINANT
        && data[TRADER_AUTHORITY] == owner[..];
    if is_owner { Ok(()) } else { Err(GuardError::NotTraderOwner.into()) }
}

/// Passes only if `orderbook` trades `asset_id`.
pub(crate) fn check_orderbook(orderbook: &AccountInfo, asset_id: u32) -> Result<(), ProgramError> {
    let data = orderbook.try_borrow_data()?;
    match data.get(ORDERBOOK_ASSET_ID) {
        Some(id) if *id == asset_id.to_le_bytes() => Ok(()),
        _ => Err(GuardError::WrongMarket.into()),
    }
}
