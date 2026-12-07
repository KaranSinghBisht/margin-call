/** Sentences only a real phone needs. Everything about an account comes from `core`. */

export const ONE_MOMENT = "One moment.";
export const STILL_WAITING = "Still waiting for the network.";
export const NO_ACCOUNT = "It's Margin Call. I can't find a Phoenix account for your wallet yet. Once you have one, I'll watch it. Bye.";
export const CANT_LOAD = "It's Margin Call. I can't reach Phoenix right now. Please call me again in a few minutes.";
export const CANT_LOAD_DANGER = "It's Margin Call. One of your positions is close to liquidation, but I can't load it right now. Please check it on Phoenix.";
export const TRY_AGAIN = "I couldn't reach Phoenix just now. Please say that again.";
export const LOST_YOU = "Sorry, I lost you for a moment.";
export const WENT_WRONG = "Sorry, something went wrong on my side. Please check your position on Phoenix.";
export const DISCONNECTED = "This phone isn't connected to Margin Call any more. Bye.";

export const CODE_OFFER =
  "It's Margin Call. Someone is connecting this phone to a Margin Call account. If that's you, press any key to hear your code. If not, just hang up.";
export const CODE_GONE = "That code has expired. Please start again on the site. Bye.";

/** Digit by digit, twice, with full stops so the voice takes its time. */
export function readCode(code: string): string {
  const digits = `${[...code].join(". ")}.`;
  return `Your code is: ${digits} Once more: ${digits} Bye.`;
}
