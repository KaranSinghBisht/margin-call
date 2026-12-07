/** What became of a transaction, in the few words the rest of the server cares about. */

import { isSolanaError, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM, SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE } from "@solana/kit";
import { guardErrorName } from "@/core/guard";

export type ChainOutcome =
  | { kind: "done" }
  | { kind: "moved" } // the position is no longer inside the line
  | { kind: "stale" } // the guard had already acted
  | { kind: "waiting" } // the guard is on hold, or acted a few seconds ago
  | { kind: "changed" } // the position has grown or changed sides since it was agreed
  | { kind: "closed" } // there is no position left
  | { kind: "failed" };

function fromCode(code: number): ChainOutcome {
  switch (guardErrorName(code)) {
    case "NotInDanger":
      return { kind: "moved" };
    case "StaleActions":
      return { kind: "stale" };
    case "TooSoon":
    case "OnHold":
      return { kind: "waiting" };
    case "PositionChanged":
      return { kind: "changed" };
    case "NoPosition":
      return { kind: "closed" };
    default:
      return { kind: "failed" };
  }
}

/** The custom error code inside an RPC error, a simulation error or a status from the network. */
function customCode(error: unknown, depth = 0): number | null {
  if (typeof error !== "object" || error === null || depth > 4) return null;
  if (isSolanaError(error, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM)) return Number(error.context.code);
  if ("InstructionError" in error && Array.isArray(error.InstructionError)) {
    const [, reason] = error.InstructionError as [unknown, unknown];
    return typeof reason === "object" && reason !== null && "Custom" in reason ? Number(reason.Custom) : null;
  }
  return "cause" in error ? customCode(error.cause, depth + 1) : null;
}

/** Null when the error doesn't say whether the transaction ran, such as a timeout. */
export function outcomeOf(error: unknown): ChainOutcome | null {
  const code = customCode(error);
  if (code !== null) return fromCode(code);
  if (isSolanaError(error, SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE)) return { kind: "failed" };
  return typeof error === "object" && error !== null && "InstructionError" in error ? { kind: "failed" } : null;
}
