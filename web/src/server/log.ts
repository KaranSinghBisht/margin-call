/** Errors for the server log. Only a label and the error's type go out: messages from other services can hold phone numbers. */

/** An error whose message we wrote ourselves, so it's safe to log. */
export class KnownError extends Error {
  override name = "KnownError";
}

export function reportError(where: string, error: unknown): void {
  const kind = error instanceof Error ? error.name : typeof error;
  const detail = error instanceof KnownError ? `: ${error.message}` : "";
  console.error(`[margin-call] ${where} failed (${kind}${detail})`);
}
