//! Error codes. Phoenix and Hawkeye errors surface through this program with their own codes, so ours start with
//! the bytes "MC" (0x4D43) and can't be mistaken for theirs.

use pinocchio::program_error::ProgramError;

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GuardError {
    /// Unknown tag, or instruction data of the wrong length.
    BadInstruction = 0x4D43_0001,
    /// Wrong number of accounts, or no trader index or trader buffer accounts.
    WrongAccounts,
    /// The account that has to sign didn't.
    MissingSignature,
    /// The Phoenix, Hawkeye or System program account isn't the real one.
    WrongProgram,
    /// An account that has to belong to Phoenix doesn't, or isn't the one Phoenix uses.
    NotPhoenix,
    /// The trader account isn't a Phoenix trader account, or the signer isn't its owner.
    NotTraderOwner,
    /// The guard account isn't this program's guard for this trader account.
    BadGuard,
    /// This trader account already has a guard.
    AlreadyArmed,
    /// Only the owner may do this.
    NotOwner,
    /// Only the operator may do this.
    NotOperator,
    /// A setting is out of bounds.
    BadSettings,
    /// `expected_actions` doesn't match: the guard has acted since the caller last looked.
    StaleActions,
    /// `cut_bps` must be between 1 and 10000.
    BadCut,
    /// The position is farther from liquidation than this action allows.
    NotInDanger,
    /// The owner turned the backstop off.
    BackstopOff,
    /// The operator asked for a hold that hasn't run out yet.
    OnHold,
    /// The backstop must wait 25 slots after the last action.
    TooSoon,
    /// A hold can last at most 9000 slots.
    HoldTooLong,
    /// The account has no position in this market.
    NoPosition,
    /// Hawkeye's answer is missing, for another market, or in a format this program doesn't know.
    BadView,
    /// The orderbook belongs to another market than `asset_id`.
    WrongMarket,
    /// Phoenix's order left the position the same size, larger, or on the other side.
    NotReduced,
    /// Arithmetic overflow.
    Overflow,
    /// The position has grown or changed sides since the owner agreed to the cut.
    PositionChanged,
}

impl From<GuardError> for ProgramError {
    fn from(error: GuardError) -> Self {
        ProgramError::Custom(error as u32)
    }
}
