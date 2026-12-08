//! The night itself. Every branch lives through the same prices and differs only in what happens when the phone rings.

use margin_call_sim::SimError;

use crate::candles::Minute;
use crate::desk::Desk;
use crate::recording::{Branch, CallAt, Point};

pub const STEP_MINUTES: usize = 5;
/// The replay's clock: 150 slots to a minute, Solana's 400 ms of before. Mainnet makes about 280 now, so a 9,000-slot hold is half an hour there and an hour here. Each minute plays its low and then its close.
const SLOTS_PER_PRICE: u64 = 75;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    /// There is no guard, so nobody rings.
    NoGuard,
    /// The phone rings and nobody picks up.
    Missed,
    Cut(u16),
    Hold(u32),
}

pub struct Night {
    pub desk: Desk,
    pub branch: Branch,
    pub call: Option<CallAt>,
    answer: Answer,
}

impl Night {
    /// Opens the position in the first minute, then lives through the rest of `minutes`.
    pub fn live(minutes: &[Minute], answer: Answer) -> Result<Self, SimError> {
        let (first, rest) = minutes.split_first().ok_or("no prices")?;
        let mut desk = Desk::open(first.close)?;
        if answer != Answer::NoGuard {
            desk.arm()?;
        }
        let mut night = Self { desk, branch: Branch::default(), call: None, answer };
        night.record()?;
        for (index, minute) in (1..).zip(rest) {
            for price in [minute.low, minute.close] {
                night.desk.advance(SLOTS_PER_PRICE, price)?;
                night.react(minute.t, price)?;
            }
            if index % STEP_MINUTES == 0 {
                night.record()?;
            }
        }
        Ok(night)
    }

    /// What happens at one price: first the phone, then the backstop, then Phoenix.
    fn react(&mut self, t: u64, mark: f64) -> Result<(), SimError> {
        let settings = self.desk.settings();
        let mut now = self.desk.point()?;
        if self.call.is_none() && within(&now, settings.call_line_bps) {
            let distance_bps = now.distance_bps.unwrap_or(0);
            self.call = Some(CallAt { t, mark, distance_bps });
            self.pick_up(t)?;
            now = self.desk.point()?;
        }
        if self.answer != Answer::NoGuard
            && within(&now, settings.act_line_bps)
            && let Some(event) = self.desk.backstop(t)?
        {
            self.branch.events.push(event);
        }
        if self.desk.is_liquidatable()? {
            let event = self.desk.liquidate(t)?;
            self.branch.events.push(event);
        }
        Ok(())
    }

    fn pick_up(&mut self, t: u64) -> Result<(), SimError> {
        let event = match self.answer {
            Answer::NoGuard | Answer::Missed => return Ok(()),
            Answer::Cut(bps) => self.desk.cut(t, bps)?,
            Answer::Hold(slots) => self.desk.hold(t, slots)?,
        };
        self.branch.events.push(event);
        Ok(())
    }

    fn record(&mut self) -> Result<(), SimError> {
        let point = self.desk.point()?;
        self.branch.points.push(point);
        Ok(())
    }
}

fn within(point: &Point, line_bps: u16) -> bool {
    point.distance_bps.is_some_and(|bps| bps <= u32::from(line_bps))
}
