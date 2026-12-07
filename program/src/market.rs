//! The Phoenix accounts a Cut or Backstop needs.

use pinocchio::{account_info::AccountInfo, program_error::ProgramError};

use crate::{
    args::IndexCounts,
    error::GuardError,
    hawkeye::HAWKEYE_ID,
    phoenix::{GLOBAL_CONFIG, LOG_AUTHORITY, PHOENIX_ID, check_orderbook},
};

/// Trader index plus trader buffer accounts. Mainnet uses one of each.
pub const MAX_INDEX_ACCOUNTS: usize = 16;
/// The fixed accounts of a Cut or Backstop, before the index accounts.
pub const FIXED_ACCOUNTS: usize = 10;

pub struct MarketAccounts<'a> {
    pub trader: &'a AccountInfo,
    pub phoenix: &'a AccountInfo,
    pub hawkeye: &'a AccountInfo,
    pub log_authority: &'a AccountInfo,
    pub global_config: &'a AccountInfo,
    pub perp_asset_map: &'a AccountInfo,
    pub orderbook: &'a AccountInfo,
    pub splines: &'a AccountInfo,
    /// Global trader index accounts, then active trader buffer accounts.
    pub indexes: &'a [AccountInfo],
}

impl<'a> MarketAccounts<'a> {
    /// Splits the accounts of a Cut or Backstop into the caller, the guard, and the market.
    pub fn split(
        accounts: &'a [AccountInfo],
        counts: IndexCounts,
    ) -> Result<(&'a AccountInfo, &'a AccountInfo, Self), GuardError> {
        let [
            caller,
            guard,
            trader,
            phoenix,
            hawkeye,
            log_authority,
            global_config,
            perp_asset_map,
            orderbook,
            splines,
            indexes @ ..,
        ] = accounts
        else {
            return Err(GuardError::WrongAccounts);
        };
        let expected =
            usize::from(counts.global_trader_index) + usize::from(counts.active_trader_buffer);
        if counts.global_trader_index == 0
            || counts.active_trader_buffer == 0
            || expected > MAX_INDEX_ACCOUNTS
            || indexes.len() != expected
        {
            return Err(GuardError::WrongAccounts);
        }
        let market = Self {
            trader,
            phoenix,
            hawkeye,
            log_authority,
            global_config,
            perp_asset_map,
            orderbook,
            splines,
            indexes,
        };
        Ok((caller, guard, market))
    }

    /// Checks that every account is the real thing and that the orderbook trades `asset_id`. The same accounts go to
    /// Hawkeye for the reads and to Phoenix for the order, so Phoenix also rejects anything it wouldn't trade with.
    pub fn check(&self, asset_id: u32) -> Result<(), ProgramError> {
        if self.phoenix.key() != &PHOENIX_ID || self.hawkeye.key() != &HAWKEYE_ID {
            return Err(GuardError::WrongProgram.into());
        }
        if self.log_authority.key() != &LOG_AUTHORITY || self.global_config.key() != &GLOBAL_CONFIG {
            return Err(GuardError::NotPhoenix.into());
        }
        let owned = [self.trader, self.perp_asset_map, self.orderbook, self.splines]
            .into_iter()
            .chain(self.indexes)
            .all(|account| account.is_owned_by(&PHOENIX_ID));
        if !owned {
            return Err(GuardError::NotPhoenix.into());
        }
        check_orderbook(self.orderbook, asset_id)
    }
}
