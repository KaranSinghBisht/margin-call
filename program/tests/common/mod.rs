//! Shared setup: one trader with an armed guard, on a real Phoenix exchange in LiteSVM.

#![allow(dead_code)] // each test file uses a different part of this module

use margin_call_guard::error::GuardError;
use margin_call_sim::exchange::{trader_account, wallet};
use margin_call_sim::guard::{self, CutEvent, GuardAccount, Settings};
use margin_call_sim::{BTC, Exchange, PhoenixAccounts, SOL};
use phoenix_rise_ix::types::Side;
use phoenix_rise_litesvm_test::{
    FixtureActor, LocalnetTransactionError, SentTransaction, SplineLiquidity,
};
use solana_instruction::{Instruction, error::InstructionError};
use solana_pubkey::Pubkey;

pub const SOL_PRICE: f64 = 71.25;
/// 56 SOL, the size in the December 3 replay.
pub const LOTS: i64 = 5_600;

pub type Sent = Result<SentTransaction, LocalnetTransactionError>;

/// A market maker quoting both sides tightly, deep enough that a cut of a few dozen SOL fills near the mark.
pub fn deep_book() -> SplineLiquidity {
    SplineLiquidity::default().spread_bps(2).depth_bps(400).base_lots_per_tick(500)
}

pub struct Desk {
    pub x: Exchange,
    pub trader: FixtureActor,
    pub operator: Pubkey,
    pub settings: Settings,
}

impl Desk {
    /// A trader with $500 who hasn't traded or armed anything yet. The mark is exactly the price a
    /// test sets, and stays there while time passes.
    pub fn new() -> Self {
        let mut desk = Self::with_phoenix_mark();
        for symbol in [SOL, BTC] {
            desk.x.follow_published_price(symbol).expect("the mark follows our price");
        }
        desk
    }

    /// The mark is Phoenix's usual median of three sources, so trades on the local book move it.
    pub fn with_phoenix_mark() -> Self {
        let mut x = Exchange::new(SOL_PRICE, deep_book()).expect("exchange starts");
        let trader = x.add_trader("trader", 500).expect("trader registers");
        let operator = x.ctx.add_signer("operator", 1_000_000_000);
        Self { x, trader, operator, settings: Settings::new(operator) }
    }

    /// Armed, delegated, and holding `lots` of SOL (negative for a short), about `bps` from liquidation.
    pub fn in_danger(lots: i64, bps: u32) -> Self {
        let mut desk = Self::new();
        desk.arm_and_delegate();
        desk.open(SOL, lots);
        desk.move_to(bps);
        desk
    }

    pub fn arm_and_delegate(&mut self) {
        let arm = guard::arm(self.owner(), self.account(), &self.settings);
        self.x.send(vec![arm], &self.trader.seed).expect("arm passes");
        self.x.delegate_to_guard(&self.trader).expect("delegation passes");
    }

    pub fn open(&mut self, symbol: &str, lots: i64) {
        let side = if lots > 0 { Side::Bid } else { Side::Ask };
        self.x.trade(&self.trader, symbol, side, lots.unsigned_abs()).expect("the position opens");
    }

    /// Moves SOL until the trader's SOL position is about `bps` from liquidation, and returns the exact distance.
    pub fn move_to(&mut self, bps: u32) -> u32 {
        self.x.move_to_distance(&self.trader, SOL, bps).expect("price moves")
    }

    pub fn owner(&self) -> Pubkey {
        wallet(&self.trader).expect("wallet")
    }

    pub fn account(&self) -> Pubkey {
        trader_account(&self.trader).expect("trader account")
    }

    pub fn phoenix(&self, symbol: &str) -> PhoenixAccounts {
        self.x.accounts(symbol).expect("market accounts")
    }

    /// Cuts the SOL position as it is now.
    pub fn cut(&mut self, cut_bps: u16, expected_actions: u64) -> Sent {
        let agreed_lots = self.lots(SOL);
        self.cut_agreed(cut_bps, expected_actions, agreed_lots)
    }

    /// Cuts the SOL position after the owner agreed to it at another size.
    pub fn cut_agreed(&mut self, cut_bps: u16, expected_actions: u64, agreed_lots: i64) -> Sent {
        let ix = self.cut_ix(SOL, cut_bps, expected_actions, agreed_lots);
        self.x.send(vec![ix], "operator")
    }

    pub fn cut_ix(&self, symbol: &str, cut_bps: u16, expected_actions: u64, agreed_lots: i64) -> Instruction {
        guard::cut(self.operator, self.account(), &self.phoenix(symbol), cut_bps, expected_actions, agreed_lots)
    }

    /// The backstop, sent by someone with no connection to the trader.
    pub fn backstop(&mut self, expected_actions: u64) -> Sent {
        let stranger = self.stranger();
        let ix = guard::backstop(stranger, self.account(), &self.phoenix(SOL), expected_actions);
        self.x.send(vec![ix], "stranger")
    }

    pub fn stranger(&mut self) -> Pubkey {
        self.x.ctx.add_signer("stranger", 1_000_000_000)
    }

    pub fn hold(&mut self, slots: u32, expected_actions: u64) -> Sent {
        let ix = guard::hold(self.operator, self.account(), slots, expected_actions);
        self.x.send(vec![ix], "operator")
    }

    pub fn update(&mut self, settings: Settings) -> Sent {
        let ix = guard::update(self.owner(), self.account(), &settings);
        let sent = self.x.send(vec![ix], &self.trader.seed);
        if sent.is_ok() {
            self.settings = settings;
        }
        sent
    }

    pub fn lots(&mut self, symbol: &str) -> i64 {
        self.x.position(&self.trader, symbol).expect("position").base_lots
    }

    pub fn distance(&mut self, symbol: &str) -> Option<u32> {
        self.x.distance_bps(&self.trader, symbol).expect("liquidation price")
    }

    pub fn guard(&self) -> GuardAccount {
        self.x.guard(&self.trader).expect("guard reads").expect("guard exists")
    }
}

/// The single event a passing Cut or Backstop logs.
pub fn event(sent: &Sent) -> CutEvent {
    let sent = sent.as_ref().unwrap_or_else(|error| panic!("{}", describe(error)));
    match guard::cut_events(&sent.metadata.logs).as_slice() {
        [event] => *event,
        events => panic!("expected one event, got {events:?}"),
    }
}

#[track_caller]
pub fn passes(sent: Sent) -> SentTransaction {
    sent.unwrap_or_else(|error| panic!("{}", describe(&error)))
}

/// Fails unless the guard itself rejected the transaction with exactly this error.
#[track_caller]
pub fn rejected(sent: Sent, expected: GuardError) {
    match sent {
        Ok(sent) => panic!("expected {expected:?}, but it passed:\n{}", sent.metadata.logs.join("\n")),
        Err(error) => assert_eq!(
            custom_code(&error),
            Some(expected as u32),
            "expected {expected:?}\n{}",
            describe(&error)
        ),
    }
}

/// The error code of the instruction that failed, whoever raised it.
pub fn custom_code(error: &LocalnetTransactionError) -> Option<u32> {
    match error.parsed.as_ref()?.error {
        InstructionError::Custom(code) => Some(code),
        _ => None,
    }
}

pub fn describe(error: &LocalnetTransactionError) -> String {
    let logs = error.metadata.as_ref().map(|failed| failed.meta.logs.join("\n")).unwrap_or_default();
    format!("{error}\n{logs}")
}
