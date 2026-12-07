/** Which voice speaks and which accent it listens for. It sounds British to everyone, like the recordings on the site. */

export interface Voice {
  name: string;
  /** The accent to expect from the caller. The voice has its own. */
  language: "en-IN" | "en-US";
}

const ORDINARY_VOICE = "Polly.Brian-Neural";

export const languageOf = (phone: string): Voice["language"] => (phone.startsWith("+91") ? "en-IN" : "en-US");

/** The countries that our line can call. Where a country has several, the busiest. */
const ZONES: [prefix: string, zone: string][] = [
  ["+91", "Asia/Kolkata"], ["+1", "America/New_York"], ["+44", "Europe/London"], ["+49", "Europe/Berlin"], ["+33", "Europe/Paris"],
  ["+81", "Asia/Tokyo"], ["+55", "America/Sao_Paulo"], ["+61", "Australia/Sydney"], ["+972", "Asia/Jerusalem"],
];

/** A guess at someone's time zone, for when no page has told us. */
export const timeZoneOf = (phone: string): string => ZONES.find(([prefix]) => phone.startsWith(prefix))?.[1] ?? "UTC";

export const voiceIn = (language: Voice["language"], preferred: string | null): Voice => ({ language, name: preferred ?? ORDINARY_VOICE });

/** "Archer", a calm British voice from the ElevenLabs voices that Twilio offers, with the model it recommends. */
const LIVE_VOICE = "L0Dsvb3SLTyegXwtm47J-v4";

/** `preferred` is "on", or the id of another ElevenLabs voice. */
export const liveVoiceIn = (language: Voice["language"], preferred: string): Voice => ({ language, name: preferred === "on" ? LIVE_VOICE : preferred });

/** Writes tickers the way they're said. Left in capitals, "SOL" can come out as three letters. */
export function forTheEar(text: string): string {
  return text.replace(/\b(?!USD)(?=[A-Z]*[AEIOU])[A-Z]{3,}\b/g, (ticker) => ticker[0] + ticker.slice(1).toLowerCase());
}
