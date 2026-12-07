//! Runs the night of December 3, 2026 through Phoenix's real mainnet programs and the guard, once for each way the call
//! can go, and writes `web/src/replay/dec3.json`, or the path given as the first argument. `docs/SPEC.md` section 2
//! describes the file.
//!
//! ```sh
//! cargo build-sbf && cargo +1.93.0 run -p margin-call-replay
//! ```

mod candles;
mod desk;
mod liquidation;
mod night;
mod recording;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use candles::Minute;
use desk::{COLLATERAL_USD, Desk, LOTS};
use margin_call_sim::{SimError, guard_program_path, hawkeye_program_path, phoenix_program_path};
use night::{Answer, Night, STEP_MINUTES};
use recording::{Account, Asked, AskedCut, Meta, Programs, Recording, Step};
use sha2::{Digest, Sha256};

/// New York time: 11:00 PM on Wed Dec 2, then noon and 6:00 PM on Thu Dec 3.
const START: u64 = 1_796_270_400_000;
const NOON: u64 = 1_796_317_200_000;
const END: u64 = 1_796_338_800_000;

const BRANCHES: [(&str, Answer); 5] = [
    ("none", Answer::NoGuard),
    ("half", Answer::Cut(5_000)),
    ("close", Answer::Cut(10_000)),
    ("hold", Answer::Hold(9_000)),
    ("missed", Answer::Missed),
];

fn main() -> Result<(), SimError> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let minutes = candles::load(&root.join("data/sol-mark-1m-dec2-dec4.json"), START, END)?;
    let recording = record(&minutes)?;
    let path = std::env::args_os().nth(1).map_or(root.join("web/src/replay/dec3.json"), PathBuf::from);
    std::fs::write(&path, serde_json::to_string(&recording)? + "\n")?;
    println!("{}", summary(&recording));
    Ok(())
}

fn record(minutes: &[Minute]) -> Result<Recording, SimError> {
    let mut branches = BTreeMap::new();
    let mut calls = Vec::new();
    for (name, answer) in BRANCHES {
        let night = Night::live(minutes, answer)?;
        calls.push(night.call.ok_or("the phone never rang")?);
        branches.insert(name.to_owned(), night.branch);
    }
    let call_at = calls[0];
    if calls.iter().any(|call| *call != call_at) {
        return Err("the phone rang at different moments".into());
    }
    let steps = minutes.iter().step_by(STEP_MINUTES).map(|minute| Step { t: minute.t, mark: minute.close });
    Ok(Recording {
        meta: meta()?,
        account: account(minutes[0].close)?,
        steps: steps.collect(),
        call_at,
        branches,
        asked: asked(minutes)?,
    })
}

fn account(price: f64) -> Result<Account, SimError> {
    let mut desk = Desk::open(price)?;
    let settings = desk.settings();
    Ok(Account {
        collateral_usd: COLLATERAL_USD,
        size: LOTS as f64 / 100.0,
        side: "long".to_owned(),
        entry_price: (desk.entry_price()? * 10_000.0).round() / 10_000.0,
        call_line_bps: settings.call_line_bps,
        act_line_bps: settings.act_line_bps,
    })
}

/// The two cuts the owner can ask for at noon, each from the same state: half the position was cut during the night.
fn asked(minutes: &[Minute]) -> Result<Asked, SimError> {
    let morning: Vec<Minute> = minutes.iter().copied().take_while(|minute| minute.t <= NOON).collect();
    let mark = morning.last().ok_or("no prices before noon")?.close;
    let ask = |cut_bps| -> Result<AskedCut, SimError> {
        let mut desk = Night::live(&morning, Answer::Cut(5_000))?.desk;
        desk.allow_cuts_any_time()?;
        let event = desk.cut(NOON, cut_bps)?;
        Ok(AskedCut { event, after: desk.point()? })
    };
    Ok(Asked { at: Step { t: NOON, mark }, half: ask(5_000)?, close: ask(10_000)? })
}

fn meta() -> Result<Meta, SimError> {
    Ok(Meta {
        symbol: "SOL".to_owned(),
        time_zone: "America/New_York".to_owned(),
        step_minutes: STEP_MINUTES,
        price_source: "Phoenix mark candles, 1m".to_owned(),
        programs: Programs {
            phoenix: sha256(&phoenix_program_path())?,
            hawkeye: sha256(&hawkeye_program_path())?,
            margin_call: sha256(&guard_program_path())?,
        },
    })
}

fn sha256(path: &Path) -> Result<String, SimError> {
    Ok(Sha256::digest(std::fs::read(path)?).iter().map(|byte| format!("{byte:02x}")).collect())
}

/// A plain table of what was written, for whoever runs this.
fn summary(recording: &Recording) -> String {
    let clock = |t: u64| {
        let minutes = (t - START) / 60_000 + 23 * 60;
        format!("{:02}:{:02}", minutes / 60 % 24, minutes % 60)
    };
    let call = recording.call_at;
    let mut lines = vec![format!(
        "Rings at {} New York, SOL at {}, {} bps from liquidation",
        clock(call.t), call.mark, call.distance_bps
    )];
    for (name, branch) in &recording.branches {
        for event in &branch.events {
            lines.push(format!(
                "{name:<7} {:?} at {}, SOL at {}: {} -> {} SOL, {:?} -> {:?} bps, fee ${}, {} CU",
                event.kind, clock(event.t), event.mark, event.size_before, event.size_after,
                event.distance_before_bps, event.distance_after_bps, event.fee_usd, event.compute_units
            ));
        }
        let end = branch.points.last().map_or(0.0, |point| point.equity_usd);
        lines.push(format!("{name:<7} ends with ${end}"));
    }
    lines.join("\n")
}
