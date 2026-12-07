/** Writes numbers as words. Voices like ElevenLabs can trip over "$1,200" or "4.9", and asking them to fix it makes them slower. */

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const SCALES: [number, string][] = [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"], [100, "hundred"]];

/** A whole number from 0 up. */
function whole(value: number): string {
  if (value < 20) return ONES[value];
  if (value < 100) return value % 10 ? `${TENS[Math.floor(value / 10)]}-${ONES[value % 10]}` : TENS[value / 10];
  const [size, name] = SCALES.find(([scale]) => value >= scale)!;
  const rest = value % size;
  return `${whole(Math.floor(value / size))} ${name}${rest ? ` ${whole(rest)}` : ""}`;
}

const decimal = (digits: string) => (digits ? ` point ${[...digits].map((digit) => ONES[Number(digit)]).join(" ")}` : "");

function dollars(units: number, fraction: string, scale: string | undefined): string {
  if (scale || (fraction && fraction.length !== 2)) return `${whole(units)}${decimal(fraction)}${scale ? ` ${scale}` : ""} dollars`;
  const cents = Number(fraction);
  const name = `${whole(units)} ${units === 1 ? "dollar" : "dollars"}`;
  return cents ? `${name} ${cents < 10 ? "oh " : ""}${whole(cents)}` : name;
}

const NUMBER = /(\$)?(\d[\d,]*)(?:\.(\d+))?(?:( million| billion)\b)?(%)?/g;

export function inWords(text: string): string {
  return text.replace(NUMBER, (found: string, sign: string | undefined, digits: string, fraction = "", scale: string | undefined, percent: string | undefined) => {
    const units = Number(digits.replace(/,/g, ""));
    if (units >= 1e15) return found;
    // "66, 70" isn't one number, so a comma at the end belongs to the sentence.
    const comma = digits.endsWith(",") ? "," : "";
    const words = sign ? dollars(units, fraction, scale?.trim()) : `${whole(units)}${decimal(fraction)}${scale ?? ""}`;
    return `${words}${percent ? " percent" : ""}${comma}`;
  });
}
