/** Splits speech where a person would breathe, so each caption matches what is being said. */
export function toSentences(text: string): string[] {
  return (text.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]?/g) ?? [text]).map((part) => part.trim()).filter(Boolean);
}

/** Roughly how long a sentence takes to say. Used when there is no sound. */
export function readingTime(sentence: string): number {
  return Math.max(1400, sentence.length * 62);
}

/** The name of a sentence's recording: 64-bit FNV-1a of its text, in hex. `scripts/voice/record.py` does the same. */
export function clipName(sentence: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(sentence)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return hash.toString(16).padStart(16, "0");
}
