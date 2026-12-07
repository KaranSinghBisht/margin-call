//! Phoenix in LiteSVM: its mainnet programs, two markets with a market maker, and helpers to trade and move prices.

use std::path::{Path, PathBuf};

use phoenix_rise_ix::admin::{
    ExchangeAdminBuilder, LeverageTier, MarketConfig, MarketFees, RiskFactors,
};
use phoenix_rise_ix::constants::{PROD_PHOENIX_GLOBAL_CONFIGURATION, PROD_PHOENIX_LOG_AUTHORITY};
use phoenix_rise_ix::hawkeye::{
    HawkeyeReturnData, HawkeyeTraderViewAccounts, ViewAssetReturn, ViewLiquidationPriceReturn,
    ViewMarginReturn, create_hawkeye_view_liquidation_price_ix, decode_hawkeye_return_data,
};
use phoenix_rise_ix::types::Side;
use phoenix_rise_litesvm_test::{
    FixtureActor, FixturePrice, LocalnetTransactionError, OrderOptions, OrderSize,
    SdkLocalnetContext, SdkLocalnetProgram, SentTransaction, SplineLiquidity,
    find_sdk_localnet_program_paths, mainnet_bpf_program_cache_dir, mainnet_bpf_programs_enabled,
    parse_pubkey,
};
use solana_compute_budget_interface::ComputeBudgetInstruction;
use solana_instruction::Instruction;
use solana_pubkey::Pubkey;

use crate::guard::{GUARD_PROGRAM, GuardAccount, guard_address};

pub type SimError = Box<dyn std::error::Error + Send + Sync>;

pub const SOL: &str = "SOL";
pub const BTC: &str = "BTC";

/// Hawkeye's liquidation price statuses.
const NO_POSITION: u8 = 0;
const FOUND: u8 = 1;
const ALREADY_LIQUIDATABLE: u8 = 2;
/// Hawkeye's side codes: 0 flat, 1 long, 2 short.
const LONG: u8 = 1;

const MAX_COMPUTE_UNITS: u32 = 1_400_000;
/// Bytes before the optional fields in Phoenix's market parameter updates.
const DISCRIMINANT_AND_SYMBOL: usize = 8 + 16;
/// Orders that open test positions may fill up to 5% from the mark.
const OPENING_SLIPPAGE: f64 = 0.05;

/// Phoenix's addresses for one market, as a Cut or Backstop needs them.
#[derive(Clone, Debug)]
pub struct PhoenixAccounts {
    pub asset_id: u32,
    pub log_authority: Pubkey,
    pub global_config: Pubkey,
    pub perp_asset_map: Pubkey,
    pub orderbook: Pubkey,
    pub splines: Pubkey,
    pub global_trader_index: Vec<Pubkey>,
    pub active_trader_buffer: Vec<Pubkey>,
}

impl PhoenixAccounts {
    /// `gti_count` and `atb_count`, as the guard's instructions encode them.
    pub fn index_counts(&self) -> [u8; 2] {
        [self.global_trader_index.len() as u8, self.active_trader_buffer.len() as u8]
    }
}

pub struct Exchange {
    pub ctx: SdkLocalnetContext,
    slot: u64,
}

impl Exchange {
    /// SOL is asset 0 with its mainnet rules; BTC is asset 1 with the test kit's. One market maker quotes both.
    pub fn new(sol_price: f64, liquidity: SplineLiquidity) -> Result<Self, SimError> {
        if !mainnet_bpf_programs_enabled() {
            return Err("run from program/, where .cargo/config.toml turns on Phoenix's mainnet programs, and unset CI, which turns them off".into());
        }
        let programs = find_sdk_localnet_program_paths().ok_or("Phoenix's programs are missing")?;
        let guard = guard_program_path();
        if !guard.exists() {
            return Err(format!("{} is missing: run cargo build-sbf", guard.display()).into());
        }
        let ctx = SdkLocalnetContext::builder(programs)
            .market_with_price(sol_market(), FixturePrice::from_usd(sol_price))
            .spline_liquidity(SOL, liquidity)
            .spline_liquidity(BTC, liquidity)
            .extra_program(SdkLocalnetProgram::new(GUARD_PROGRAM, guard))
            .build()?;
        let mut exchange = Self { ctx, slot: 0 };
        exchange.warp(1_000)?;
        Ok(exchange)
    }

    pub fn slot(&self) -> u64 {
        self.slot
    }

    /// Lets `slots` pass and republishes the current prices, so nothing looks stale.
    pub fn warp(&mut self, slots: u64) -> Result<(), SimError> {
        self.slot += slots;
        self.ctx.svm.warp_to_slot(self.slot);
        self.ctx.refresh_all_prices()?;
        Ok(())
    }

    /// Moves the mark, the index and the market maker's quotes together.
    pub fn set_mark(&mut self, symbol: &str, usd: f64) -> Result<(), SimError> {
        self.ctx.set_mark_price(symbol, usd)?;
        Ok(())
    }

    /// Makes the price we publish the only source of the mark, so the mark is always exactly that price.
    ///
    /// Phoenix normally takes the median of three sources: spot plus a smoothed basis, its own book, and other
    /// exchanges. A recorded mark is already the result of that, and running it through the formula again with a local
    /// book would change it.
    pub fn follow_published_price(&mut self, symbol: &str) -> Result<(), SimError> {
        let metadata = self.ctx.metadata_unchecked()?;
        let risk_authority = parse_pubkey(&metadata.keys().current_authorities.risk_authority)?;
        let perp_asset_map = parse_pubkey(&metadata.keys().perp_asset_map)?;
        // The SDK only exposes one field of this instruction. Keep its accounts, discriminant and symbol, and write the
        // 15 optional fields here.
        let mut update: Instruction = ExchangeAdminBuilder::new(risk_authority)
            .update_after_hours_radius(perp_asset_map, symbol, 0)?
            .into();
        update.data.truncate(DISCRIMINANT_AND_SYMBOL);
        update.data.extend([0; 4]); // keep the smoothing period and the three radii
        for weight in [0_u64, 0, 100] {
            update.data.push(1); // weights of spot, book and published price
            update.data.extend(weight.to_le_bytes());
        }
        update.data.extend([0; 8]); // keep the staleness and oracle rules
        self.ctx.try_send_as(vec![update], "payer")?;
        Ok(())
    }

    /// A trader with `usd` of USDC in their Phoenix account.
    pub fn add_trader(&mut self, name: &str, usd: u64) -> Result<FixtureActor, SimError> {
        Ok(self.ctx.add_actor(name, usd * 1_000_000)?)
    }

    /// Opens or adds to a position with a market order.
    pub fn trade(
        &mut self,
        trader: &FixtureActor,
        symbol: &str,
        side: Side,
        lots: u64,
    ) -> Result<SentTransaction, SimError> {
        let mark = self.mark_usd(symbol)?;
        let limit = match side {
            Side::Bid => mark * (1.0 + OPENING_SLIPPAGE),
            Side::Ask => mark * (1.0 - OPENING_SLIPPAGE),
        };
        let order = self.ctx.market_order_with(
            trader,
            symbol,
            side,
            OrderSize::BaseLots(lots),
            limit,
            OrderOptions::default(),
        )?;
        Ok(self.send(vec![order], &trader.seed)?)
    }

    /// Hands the trader account's position authority to its guard.
    pub fn delegate_to_guard(&mut self, trader: &FixtureActor) -> Result<(), SimError> {
        let guard = guard_address(&trader_account(trader)?);
        self.ctx.delegate_position_authority(trader, guard)?;
        Ok(())
    }

    /// Sends with the compute budget at its maximum. The fee payer is named by its signer seed.
    pub fn send(
        &mut self,
        mut instructions: Vec<Instruction>,
        payer: &str,
    ) -> Result<SentTransaction, LocalnetTransactionError> {
        let budget = ComputeBudgetInstruction::set_compute_unit_limit(MAX_COMPUTE_UNITS);
        instructions.insert(0, budget);
        self.ctx.try_send_as(instructions, payer)
    }

    pub fn accounts(&self, symbol: &str) -> Result<PhoenixAccounts, SimError> {
        let metadata = self.ctx.metadata_unchecked()?;
        let market = metadata.get_market(symbol).ok_or_else(|| format!("no {symbol} market"))?;
        let keys = metadata.keys();
        Ok(PhoenixAccounts {
            asset_id: market.asset_id,
            log_authority: PROD_PHOENIX_LOG_AUTHORITY,
            global_config: PROD_PHOENIX_GLOBAL_CONFIGURATION,
            perp_asset_map: parse_pubkey(&keys.perp_asset_map)?,
            orderbook: parse_pubkey(&market.market_pubkey)?,
            splines: parse_pubkey(&market.spline_pubkey)?,
            global_trader_index: parse_all(&keys.global_trader_index)?,
            active_trader_buffer: parse_all(&keys.active_trader_buffer)?,
        })
    }

    pub fn mark_usd(&self, symbol: &str) -> Result<f64, SimError> {
        let metadata = self.ctx.metadata_unchecked()?;
        let mark = metadata
            .get_perp_asset_metadata(symbol)
            .ok_or_else(|| format!("no {symbol} market"))?
            .mark_price;
        self.ticks_to_usd(symbol, mark.as_inner())
    }

    pub fn ticks_to_usd(&self, symbol: &str, ticks: u64) -> Result<f64, SimError> {
        let metadata = self.ctx.metadata_unchecked()?;
        let market = metadata.get_market(symbol).ok_or_else(|| format!("no {symbol} market"))?;
        let quote_lots_per_base_unit =
            (ticks * market.tick_size) as f64 * 10f64.powi(i32::from(market.base_lots_decimals));
        Ok(quote_lots_per_base_unit / 1_000_000.0)
    }

    pub fn position(&mut self, trader: &FixtureActor, symbol: &str) -> Result<ViewAssetReturn, SimError> {
        Ok(self.ctx.position(trader, symbol)?)
    }

    pub fn margin(&mut self, trader: &FixtureActor) -> Result<ViewMarginReturn, SimError> {
        Ok(self.ctx.margin(trader)?)
    }

    /// Hawkeye's liquidation price for one position. The test kit has no helper for this view.
    pub fn liquidation(
        &mut self,
        trader: &FixtureActor,
        symbol: &str,
    ) -> Result<ViewLiquidationPriceReturn, SimError> {
        let accounts = self.accounts(symbol)?;
        let view = create_hawkeye_view_liquidation_price_ix(
            HawkeyeTraderViewAccounts {
                phoenix_program_id: phoenix_rise_ix::constants::PROD_PHOENIX_PROGRAM_ID,
                global_config: accounts.global_config,
                global_trader_index: accounts.global_trader_index,
                active_trader_buffer: accounts.active_trader_buffer,
                perp_asset_map: accounts.perp_asset_map,
                trader: trader_account(trader)?,
            },
            accounts.asset_id,
        );
        let sent = self.ctx.try_send_as(vec![view.into()], "payer")?;
        match decode_hawkeye_return_data(&sent.metadata.return_data.data)? {
            HawkeyeReturnData::LiquidationPrice(view) => Ok(view),
            _ => Err("Hawkeye answered another question".into()),
        }
    }

    /// The distance from liquidation in hundredths of a percent, or `None` if Phoenix gives no liquidation price.
    pub fn distance_bps(&mut self, trader: &FixtureActor, symbol: &str) -> Result<Option<u32>, SimError> {
        distance_bps(&self.liquidation(trader, symbol)?)
    }

    /// Moves the mark until the trader's position is about `bps` from liquidation, and returns the exact distance.
    pub fn move_to_distance(
        &mut self,
        trader: &FixtureActor,
        symbol: &str,
        bps: u32,
    ) -> Result<u32, SimError> {
        // In a cross-margin account the liquidation price depends a little on the mark, so step towards it.
        for _ in 0..4 {
            let view = self.liquidation(trader, symbol)?;
            if view.status != FOUND {
                return Err(format!("no liquidation price (status {})", view.status).into());
            }
            let liquidation = self.ticks_to_usd(symbol, view.liquidation_price_ticks)?;
            let away = f64::from(bps) / 10_000.0;
            let mark = if view.side == LONG { liquidation / (1.0 - away) } else { liquidation / (1.0 + away) };
            self.set_mark(symbol, mark)?;
        }
        self.distance_bps(trader, symbol)?.ok_or_else(|| "no liquidation price".into())
    }

    pub fn guard(&self, trader: &FixtureActor) -> Result<Option<GuardAccount>, SimError> {
        let address = guard_address(&trader_account(trader)?);
        let account = self.ctx.svm.get_account(&address).filter(|account| account.owner == GUARD_PROGRAM);
        match account {
            None => Ok(None),
            Some(account) => GuardAccount::read(&account.data)
                .map(Some)
                .ok_or_else(|| "the guard account doesn't match the spec".into()),
        }
    }
}

/// The formula from the spec, worked out here independently of the program.
pub fn distance_bps(view: &ViewLiquidationPriceReturn) -> Result<Option<u32>, SimError> {
    let mark = u128::from(view.mark_price_ticks);
    match view.status {
        ALREADY_LIQUIDATABLE => Ok(Some(0)),
        FOUND if mark > 0 => {
            let gap = mark.abs_diff(u128::from(view.liquidation_price_ticks));
            Ok(Some(u32::try_from(gap * 10_000 / mark)?))
        }
        NO_POSITION | 3 => Ok(None),
        status => Err(format!("unknown liquidation status {status}").into()),
    }
}

pub fn trader_account(trader: &FixtureActor) -> Result<Pubkey, SimError> {
    Ok(parse_pubkey(&trader.trader_account)?)
}

pub fn wallet(trader: &FixtureActor) -> Result<Pubkey, SimError> {
    Ok(parse_pubkey(&trader.pubkey)?)
}

/// The program under test, built with `cargo build-sbf`.
pub fn guard_program_path() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../target/deploy/margin_call_guard.so")
}

/// Phoenix's mainnet program, as the test kit downloaded it.
pub fn phoenix_program_path() -> PathBuf {
    mainnet_bpf_program_cache_dir().join("phoenix_eternal-mainnet.so")
}

/// Hawkeye's mainnet program, as the test kit downloaded it.
pub fn hawkeye_program_path() -> PathBuf {
    mainnet_bpf_program_cache_dir().join("phoenix_hawkeye-mainnet.so")
}

/// SOL's rules on Phoenix mainnet, from GET https://perp-api.phoenix.trade/v1/view/exchange/market/SOL on Dec 7, 2026.
pub fn sol_market() -> MarketConfig {
    let tier = |upper_bound_size, max_leverage| LeverageTier {
        upper_bound_size,
        max_leverage,
        limit_order_risk_factor: 10_000,
    };
    MarketConfig::builder()
        .symbol(SOL)
        .tick_size_in_quote_lots_per_base_lot(100)
        .base_lot_decimals(2)
        .fees(MarketFees { taker_fee_micro: 350, maker_fee_micro: 50 })
        .leverage_tiers([
            tier(32_164_684, 25),
            tier(32_164_685, 1),
            tier(32_164_686, 1),
            tier(32_164_687, 1),
        ])
        .risk_factors(RiskFactors { maintenance_bps: 5_000, backstop_bps: 2_000, high_risk_bps: 1_000 })
        .cancel_order_risk_factor(7_500)
        .max_liquidation_size(500_000)
        .open_interest_cap(32_164_684)
        .upnl_risk_factor(10_000)
        .upnl_risk_factor_for_withdrawals(7_000)
        .build()
        .expect("SOL's mainnet rules are valid")
}

fn parse_all(keys: &[String]) -> Result<Vec<Pubkey>, SimError> {
    keys.iter().map(|key| Ok(parse_pubkey(key)?)).collect()
}
