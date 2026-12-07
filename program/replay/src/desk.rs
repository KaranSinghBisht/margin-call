//! The practice account on a local Phoenix: what it can do, and what Phoenix says about it.

use margin_call_sim::exchange::{distance_bps, trader_account, wallet};
use margin_call_sim::guard::{self, ANYTIME, CutEvent, Settings};
use margin_call_sim::{Exchange, SOL, SimError};
use phoenix_rise_events::MarketEvent;
use phoenix_rise_ix::types::Side;
use phoenix_rise_litesvm_test::{FixtureActor, LocalnetTransactionError, SentTransaction, SplineLiquidity};
use solana_pubkey::Pubkey;

use crate::liquidation::liquidate_long;
use crate::recording::{Event, Kind, Point};

pub const COLLATERAL_USD: u64 = 500;
pub const LOTS: u64 = 5_600;
/// SOL's smallest order on Phoenix is 0.01 SOL.
const LOTS_PER_SOL: f64 = 100.0;
const LAMPORTS: u64 = 1_000_000_000;

/// The guard's error for a backstop during a hold.
const ON_HOLD: u32 = guard::ERROR_BASE + 16;

/// Sized from five snapshots of Phoenix's live SOL book on Mon Dec 7, 2026: the best quotes one tick from the middle,
/// and 56 SOL filling about 0.02% from it.
fn mainnet_like_book() -> SplineLiquidity {
    SplineLiquidity::default().spread_bps(1).depth_bps(400).base_lots_per_tick(3_000)
}

pub struct Desk {
    exchange: Exchange,
    trader: FixtureActor,
    settings: Settings,
    /// Anyone: runs the backstop and Phoenix's liquidations.
    stranger: Pubkey,
    actions: u64,
}

impl Desk {
    /// $500 of USDC, and a market order for 56 SOL at `price`.
    pub fn open(price: f64) -> Result<Self, SimError> {
        let mut exchange = Exchange::new(price, mainnet_like_book())?;
        exchange.follow_published_price(SOL)?;
        let trader = exchange.add_trader("practice", COLLATERAL_USD)?;
        exchange.trade(&trader, SOL, Side::Bid, LOTS)?;
        let operator = exchange.ctx.add_signer("operator", LAMPORTS);
        let stranger = exchange.ctx.add_signer("stranger", LAMPORTS);
        Ok(Self { exchange, trader, settings: Settings::new(operator), stranger, actions: 0 })
    }

    pub fn settings(&self) -> Settings {
        self.settings
    }

    /// The average price the position was opened at, from Phoenix.
    pub fn entry_price(&mut self) -> Result<f64, SimError> {
        let position = self.exchange.position(&self.trader, SOL)?;
        Ok(position.entry_price_quote_lots_per_base_lot as f64 / 1_000_000.0 * LOTS_PER_SOL)
    }

    pub fn arm(&mut self) -> Result<(), SimError> {
        let arm = guard::arm(wallet(&self.trader)?, trader_account(&self.trader)?, &self.settings);
        self.exchange.send(vec![arm], &self.trader.seed)?;
        self.exchange.delegate_to_guard(&self.trader)
    }

    /// The owner lets the operator cut when the position isn't in danger.
    pub fn allow_cuts_any_time(&mut self) -> Result<(), SimError> {
        self.settings.flags = ANYTIME;
        let update = guard::update(wallet(&self.trader)?, trader_account(&self.trader)?, &self.settings);
        self.exchange.send(vec![update], &self.trader.seed)?;
        Ok(())
    }

    /// Lets `slots` pass and moves the mark to `price`.
    pub fn advance(&mut self, slots: u64, price: f64) -> Result<(), SimError> {
        self.exchange.warp(slots)?;
        self.exchange.set_mark(SOL, price)
    }

    /// Phoenix's view of the account at the current mark.
    pub fn point(&mut self) -> Result<Point, SimError> {
        let margin = self.exchange.margin(&self.trader)?;
        let view = self.exchange.liquidation(&self.trader, SOL)?;
        let lots = self.exchange.position(&self.trader, SOL)?.base_lots;
        let distance = distance_bps(&view)?;
        let liq_price = match distance {
            Some(bps) if bps > 0 => Some(self.exchange.ticks_to_usd(SOL, view.liquidation_price_ticks)?),
            _ => None,
        };
        // Phoenix's effective collateral: what's left of the deposit, plus the open position's profit or loss. SOL's
        // profits count in full, so this is the account's equity.
        let equity_usd = cents(margin.effective_collateral_quote_lots);
        Ok(Point {
            equity_usd,
            pnl_usd: cents(margin.effective_collateral_quote_lots - COLLATERAL_USD as i64 * 1_000_000),
            size: sol(lots),
            liq_price,
            distance_bps: distance,
            open: lots != 0,
        })
    }

    pub fn is_liquidatable(&mut self) -> Result<bool, SimError> {
        Ok(self.exchange.margin(&self.trader)?.is_liquidatable == 1)
    }

    pub fn cut(&mut self, t: u64, cut_bps: u16) -> Result<Event, SimError> {
        let phoenix = self.exchange.accounts(SOL)?;
        let operator = self.settings.operator;
        let lots = self.exchange.position(&self.trader, SOL)?.base_lots;
        let ix = guard::cut(operator, trader_account(&self.trader)?, &phoenix, cut_bps, self.actions, lots);
        let sent = self.exchange.send(vec![ix], "operator")?;
        self.guarded_event(t, Kind::Cut, &sent)
    }

    pub fn hold(&mut self, t: u64, slots: u32) -> Result<Event, SimError> {
        let before = self.point()?;
        let ix = guard::hold(self.settings.operator, trader_account(&self.trader)?, slots, self.actions);
        let sent = self.exchange.send(vec![ix], "operator")?;
        self.actions += 1;
        let after = self.point()?;
        let sizes = (before.size, after.size);
        self.event(t, Kind::Hold, sizes, (before.distance_bps, after.distance_bps), &sent)
    }

    /// Runs the backstop, or returns `None` if the owner's hold is still on.
    pub fn backstop(&mut self, t: u64) -> Result<Option<Event>, SimError> {
        let phoenix = self.exchange.accounts(SOL)?;
        let ix = guard::backstop(self.stranger, trader_account(&self.trader)?, &phoenix, self.actions);
        match self.exchange.send(vec![ix], "stranger") {
            Ok(sent) => self.guarded_event(t, Kind::Backstop, &sent).map(Some),
            Err(error) if guard_error(&error) == Some(ON_HOLD) => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    /// Phoenix's liquidator sells the whole position, as it did on mainnet that night.
    pub fn liquidate(&mut self, t: u64) -> Result<Event, SimError> {
        let before = self.point()?;
        let lots = self.exchange.position(&self.trader, SOL)?.base_lots.unsigned_abs();
        let mark = self.exchange.liquidation(&self.trader, SOL)?.mark_price_ticks;
        let limit = mark * 99 / 100;
        let ix = liquidate_long(&self.exchange, self.stranger, &self.trader, lots, limit)?;
        let sent = self.exchange.send(vec![ix], "stranger")?;
        let after = self.point()?;
        let sizes = (before.size, after.size);
        self.event(t, Kind::Liquidated, sizes, (before.distance_bps, after.distance_bps), &sent)
    }

    /// A cut or backstop, with its sizes and distances taken from the event the guard program logged.
    fn guarded_event(&mut self, t: u64, kind: Kind, sent: &SentTransaction) -> Result<Event, SimError> {
        let logged = guard::cut_events(&sent.metadata.logs);
        let [CutEvent { lots_before, lots_after, distance_before_bps, distance_after_bps, actions, .. }] =
            logged[..]
        else {
            return Err(format!("expected one guard event, got {}", logged.len()).into());
        };
        self.actions = actions;
        let sizes = (sol(lots_before), sol(lots_after));
        self.event(t, kind, sizes, (distance_before_bps, distance_after_bps), sent)
    }

    fn event(
        &mut self,
        t: u64,
        kind: Kind,
        (size_before, size_after): (f64, f64),
        (distance_before_bps, distance_after_bps): (Option<u32>, Option<u32>),
        sent: &SentTransaction,
    ) -> Result<Event, SimError> {
        Ok(Event {
            t,
            kind,
            mark: self.exchange.mark_usd(SOL)?,
            size_before,
            size_after,
            distance_before_bps,
            distance_after_bps,
            fee_usd: cents(self.fees(sent)?),
            compute_units: sent.metadata.compute_units_consumed,
            logs: sent.metadata.logs.clone(),
        })
    }

    /// What Phoenix charged the practice account in this transaction, from Phoenix's own events.
    fn fees(&self, sent: &SentTransaction) -> Result<i64, SimError> {
        let account = trader_account(&self.trader)?.to_bytes();
        let parsed = sent.events();
        let charged = parsed.instructions.iter().flat_map(|ix| &ix.events).map(|event| match event {
            MarketEvent::TradeSummary(trade) if trade.trader.as_ref() == account => {
                trade.fee_in_quote_lots.as_inner()
            }
            MarketEvent::LiquidationWithFee(liquidation) => liquidation.fee_charged.as_inner(),
            _ => 0,
        });
        Ok(i64::try_from(charged.sum::<u64>())?)
    }
}

fn guard_error(error: &LocalnetTransactionError) -> Option<u32> {
    match error.parsed.as_ref()?.error {
        solana_instruction::error::InstructionError::Custom(code) => Some(code),
        _ => None,
    }
}

/// Phoenix counts in millionths of a dollar.
fn cents(quote_lots: i64) -> f64 {
    (quote_lots as f64 / 10_000.0).round() / 100.0
}

fn sol(lots: i64) -> f64 {
    lots as f64 / LOTS_PER_SOL
}
