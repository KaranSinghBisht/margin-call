/**
 * The text a wallet signs when someone sets up a line. The site builds it, the server builds it again and checks the
 * signature, so both must use these functions. Nothing here can move money: it is a message, not a transaction.
 */

export interface SignedRequest {
  /** The site's host, such as `window.location.host`. A signature made for another site is refused. */
  host: string;
  wallet: string;
  /** `new Date().toISOString()`. Good for five minutes, once. */
  signedAt: string;
}

const PROMISE = "This only proves the wallet is yours. It can't move money or place trades.";

/** International format: "+" and 8 to 15 digits. Spaces, dashes and brackets are tidied away. Null if it isn't a phone number. */
export function toE164(input: string): string | null {
  const tidy = input.replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(tidy) ? tidy : null;
}

/** Connects a phone. `phone` must be the output of `toE164`. */
export function connectMessage({ host, wallet, phone, signedAt }: SignedRequest & { phone: string }): string {
  return [`Connect this phone to Margin Call on ${host}.`, "", `Phone: ${phone}`, `Wallet: ${wallet}`, `Time: ${signedAt}`, "", PROMISE].join("\n");
}

/** Opens the settings of a line that is already connected, for example from another browser. */
export function signInMessage({ host, wallet, signedAt }: SignedRequest): string {
  return [`Sign in to Margin Call on ${host}.`, "", `Wallet: ${wallet}`, `Time: ${signedAt}`, "", PROMISE].join("\n");
}
