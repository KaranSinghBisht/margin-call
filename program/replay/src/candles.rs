//! Phoenix's recorded SOL mark prices, one candle a minute.

use std::path::Path;

use margin_call_sim::SimError;
use serde::Deserialize;

const MINUTE_MS: u64 = 60_000;

#[derive(Deserialize)]
struct Candle {
    time: u64,
    #[serde(rename = "markLow")]
    low: f64,
    #[serde(rename = "markClose")]
    close: f64,
}

/// One minute of the night. A long only gets into danger on the way down, so the high isn't needed.
#[derive(Clone, Copy, Debug)]
pub struct Minute {
    /// When the minute starts, in Unix milliseconds.
    pub t: u64,
    pub low: f64,
    pub close: f64,
}

/// The minutes from `start` to `end`, both included. Fails if one is missing, so a gap can't pass for a quiet market.
pub fn load(path: &Path, start: u64, end: u64) -> Result<Vec<Minute>, SimError> {
    let candles: Vec<Candle> = serde_json::from_slice(&std::fs::read(path)?)?;
    let minutes: Vec<Minute> = candles
        .into_iter()
        .filter(|candle| (start..=end).contains(&candle.time))
        .map(|candle| Minute { t: candle.time, low: candle.low, close: candle.close })
        .collect();
    let expected = (start..=end).step_by(MINUTE_MS as usize);
    if !minutes.iter().map(|minute| minute.t).eq(expected) {
        return Err(format!("{} doesn't have every minute from {start} to {end}", path.display()).into());
    }
    Ok(minutes)
}
