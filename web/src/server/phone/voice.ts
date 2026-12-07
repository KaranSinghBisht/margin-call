/** Which voice speaks and which accent it listens for. */

export interface Voice {
  name: string;
  /** For speech recognition and for the spoken text. */
  language: "en-IN" | "en-US";
}

const DEFAULT_VOICES = { "en-IN": "Polly.Kajal-Neural", "en-US": "Polly.Joanna-Neural" } as const;

export const languageOf = (phone: string): Voice["language"] => (phone.startsWith("+91") ? "en-IN" : "en-US");

export const voiceIn = (language: Voice["language"], preferred: string | null): Voice => ({ language, name: preferred ?? DEFAULT_VOICES[language] });

/** ElevenLabs voices that Twilio offers for each accent, with the model it recommends. */
const LIVE_VOICES = { "en-IN": "mCQMfsqGDT6IDkEKR20a-v4", "en-US": "UgBBYS2sOqTuMpoF3BR0-v4" } as const;

/** `preferred` is "on", or the id of another ElevenLabs voice. */
export const liveVoiceIn = (language: Voice["language"], preferred: string): Voice => ({ language, name: preferred === "on" ? LIVE_VOICES[language] : preferred });

/** Writes tickers the way they're said. Left in capitals, "SOL" can come out as three letters. */
export function forTheEar(text: string): string {
  return text.replace(/\b(?!USD)(?=[A-Z]*[AEIOU])[A-Z]{3,}\b/g, (ticker) => ticker[0] + ticker.slice(1).toLowerCase());
}
