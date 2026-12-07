/** Which voice speaks and which accent it listens for. */

export interface Voice {
  name: string;
  /** For speech recognition and for the spoken text. */
  language: "en-IN" | "en-US";
}

const DEFAULT_VOICES = { "en-IN": "Polly.Kajal-Neural", "en-US": "Polly.Joanna-Neural" } as const;

export const languageOf = (phone: string): Voice["language"] => (phone.startsWith("+91") ? "en-IN" : "en-US");

export const voiceIn = (language: Voice["language"], preferred: string | null): Voice => ({ language, name: preferred ?? DEFAULT_VOICES[language] });

/** Writes tickers the way they're said. Left in capitals, "SOL" can come out as three letters. */
export function forTheEar(text: string): string {
  return text.replace(/\b(?!USD)(?=[A-Z]*[AEIOU])[A-Z]{3,}\b/g, (ticker) => ticker[0] + ticker.slice(1).toLowerCase());
}
