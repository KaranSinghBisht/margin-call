/** The guard's error codes, from `program/src/error.rs`. They start with the bytes "MC", so they can't clash with Phoenix's. */

const FIRST = 0x4d43_0001;

const NAMES = [
  "BadInstruction", "WrongAccounts", "MissingSignature", "WrongProgram", "NotPhoenix", "NotTraderOwner", "BadGuard", "AlreadyArmed",
  "NotOwner", "NotOperator", "BadSettings", "StaleActions", "BadCut", "NotInDanger", "BackstopOff", "OnHold", "TooSoon", "HoldTooLong",
  "NoPosition", "BadView", "WrongMarket", "NotReduced", "Overflow", "PositionChanged",
] as const;

export type GuardErrorName = (typeof NAMES)[number];

export const guardErrorName = (code: number): GuardErrorName | null => NAMES[code - FIRST] ?? null;
export const guardErrorCode = (name: GuardErrorName): number => FIRST + NAMES.indexOf(name);
