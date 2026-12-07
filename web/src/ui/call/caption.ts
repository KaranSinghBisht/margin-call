/** The voice says "58 dollars 93" because that's how it should sound. On screen the same words read better as $58.93. */
export function forTheEye(sentence: string): string {
  return sentence
    .replace(/(\d[\d,]*) dollars? oh (\d)\b/g, "$$$1.0$2")
    .replace(/(\d[\d,]*) dollars? (\d{2})\b/g, "$$$1.$2")
    .replace(/(\d[\d,]*) dollars?\b/g, "$$$1")
    .replace(/(\d+(?:\.\d+)?) percent\b/g, "$1%")
    .replace(/'/g, "\u2019");
}
