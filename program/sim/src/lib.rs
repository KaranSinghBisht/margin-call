//! A real Phoenix exchange inside LiteSVM: Phoenix's own mainnet programs, SOL under its mainnet rules, and the guard
//! program. The guard client here is written from the layout tables in `docs/SPEC.md`, not from the program's code, so
//! if the two ever disagree, a test fails.

pub mod exchange;
pub mod guard;

pub use exchange::{
    BTC, Exchange, PhoenixAccounts, SOL, SimError, guard_program_path, hawkeye_program_path,
    phoenix_program_path, sol_market,
};
