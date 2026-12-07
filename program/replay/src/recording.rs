//! The shape of `web/src/replay/dec3.json`, as `docs/SPEC.md` section 2 describes it.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recording {
    pub meta: Meta,
    pub account: Account,
    pub steps: Vec<Step>,
    pub call_at: CallAt,
    pub branches: BTreeMap<String, Branch>,
    pub asked: Asked,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Meta {
    pub symbol: String,
    pub time_zone: String,
    pub step_minutes: usize,
    pub price_source: String,
    pub programs: Programs,
}

/// The sha256 of each program binary that ran.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Programs {
    pub phoenix: String,
    pub hawkeye: String,
    pub margin_call: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub collateral_usd: u64,
    pub size: f64,
    pub side: String,
    pub entry_price: f64,
    pub call_line_bps: u16,
    pub act_line_bps: u16,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Step {
    pub t: u64,
    pub mark: f64,
}

/// The moment the phone rings.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CallAt {
    pub t: u64,
    pub mark: f64,
    pub distance_bps: u32,
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Branch {
    /// One per step.
    pub points: Vec<Point>,
    pub events: Vec<Event>,
}

/// The account as Phoenix sees it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Point {
    pub equity_usd: f64,
    pub pnl_usd: f64,
    pub size: f64,
    pub liq_price: Option<f64>,
    pub distance_bps: Option<u32>,
    pub open: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Cut,
    Hold,
    Backstop,
    Liquidated,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub t: u64,
    pub kind: Kind,
    pub mark: f64,
    pub size_before: f64,
    pub size_after: f64,
    pub distance_before_bps: Option<u32>,
    pub distance_after_bps: Option<u32>,
    pub fee_usd: f64,
    pub compute_units: u64,
    pub logs: Vec<String>,
}

/// The owner rings at noon, after cutting half during the night, and asks for another cut.
#[derive(Debug, Serialize, Deserialize)]
pub struct Asked {
    pub at: Step,
    pub half: AskedCut,
    pub close: AskedCut,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct AskedCut {
    pub event: Event,
    pub after: Point,
}
