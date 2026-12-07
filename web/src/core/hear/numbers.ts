/** Finds numbers in speech, as digits or as words: "65.50", "$1,200", "80k", "sixty five fifty", "66 dollars 91". */

export interface HeardNumber {
  value: number;
  unit: "dollars" | "percent" | null;
  /** The words it came from, for error messages and tests. */
  raw: string;
}

const words = (from: number, step: number, list: string) =>
  new Map(list.split(" ").map((word, index) => [word, from + index * step] as const));

const ONES = words(0, 1, "zero one two three four five six seven eight nine").set("oh", 0);
const TEENS = words(10, 1, "ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen");
const TENS = words(20, 10, "twenty thirty forty fifty sixty seventy eighty ninety");
const SCALES = new Map([["thousand", 1_000], ["k", 1_000], ["grand", 1_000], ["million", 1_000_000]]);

/** A comma only belongs to a number when a digit follows. */
const TOKEN = /\$?\d(?:[\d,]*\d)?(?:\.\d+)?[km]?%?|[a-z]+|%/g;
const DIGITS = /^(\$)?([\d,]+(?:\.\d+)?)([km])?(%)?$/;

interface Parsed {
  value: number;
  next: number;
}

/** 0 to 99 in words: "sixty five", "twelve", "eight". */
function readSmall(tokens: string[], at: number): Parsed | null {
  const word = tokens[at] ?? "";
  const single = TEENS.get(word) ?? ONES.get(word);
  if (single !== undefined) return { value: single, next: at + 1 };
  const ten = TENS.get(word);
  if (ten === undefined) return null;
  const unit = ONES.get(tokens[at + 1] ?? "");
  return unit ? { value: ten + unit, next: at + 2 } : { value: ten, next: at + 1 };
}

/** 0 to 999 in words: "a hundred and five", "two hundred". */
function readHundreds(tokens: string[], at: number): Parsed | null {
  const head = tokens[at] === "a" && tokens[at + 1] === "hundred" ? { value: 1, next: at + 1 } : readSmall(tokens, at);
  if (!head || tokens[head.next] !== "hundred") return head;
  let next = head.next + 1;
  if (tokens[next] === "and") next++;
  const rest = readSmall(tokens, next);
  return rest ? { value: head.value * 100 + rest.value, next: rest.next } : { value: head.value * 100, next: head.next + 1 };
}

function readDecimals(tokens: string[], at: number): { text: string; next: number } | null {
  let text = "";
  let next = at;
  for (; next < tokens.length; next++) {
    const digit = /^\d+$/.test(tokens[next]) ? tokens[next] : ONES.get(tokens[next]);
    if (digit === undefined) break;
    text += digit;
  }
  return text ? { text, next } : null;
}

/** A whole number in words, with "thousand", "million" and "point five". */
function readWords(tokens: string[], at: number): Parsed | null {
  let part = readHundreds(tokens, at);
  if (!part) return null;
  let total = 0;
  for (let scale = scaleAt(tokens, part.next); scale; scale = scaleAt(tokens, part.next)) {
    total += part.value * scale;
    const following = readHundreds(tokens, part.next + 1);
    if (!following) return { value: total, next: part.next + 1 };
    part = following;
  }
  const value = total + part.value;
  const decimals = tokens[part.next] === "point" ? readDecimals(tokens, part.next + 1) : null;
  return decimals ? { value: Number(`${value}.${decimals.text}`), next: decimals.next } : { value, next: part.next };
}

const scaleAt = (tokens: string[], at: number) => SCALES.get(tokens[at] ?? "");

function readDigits(token: string): { value: number; unit: HeardNumber["unit"] } | null {
  const match = DIGITS.exec(token);
  if (!match) return null;
  const value = Number(match[2].replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  const scale = match[3] === "k" ? 1_000 : match[3] === "m" ? 1_000_000 : 1;
  return { value: value * scale, unit: match[4] ? "percent" : match[1] ? "dollars" : null };
}

function readUnit(word: string | undefined): HeardNumber["unit"] {
  if (word === "percent" || word === "%") return "percent";
  if (word === "dollars" || word === "dollar" || word === "bucks") return "dollars";
  return null;
}

const isCents = (word: string | undefined) => word === "cents" || word === "cent";

/** What follows the dollars: "91", "oh 5", "and 91 cents". In "66 dollars, 5 percent" and "500 dollars and 5 SOL" the 5 is something else. */
function readCents(tokens: string[], at: number, saidDollars: boolean): Parsed | null {
  const and = saidDollars && tokens[at] === "and";
  const cents = readBareCents(tokens, and ? at + 1 : at, saidDollars);
  if (!cents || readUnit(tokens[cents.next]) === "percent" || (and && !isCents(tokens[cents.next]))) return null;
  return isCents(tokens[cents.next]) ? { ...cents, next: cents.next + 1 } : cents;
}

/** Cents after dollars: "66 dollars 91", "66 dollars oh 5", "sixty five fifty". A bare "65 5" isn't cents. */
function readBareCents(tokens: string[], at: number, saidDollars: boolean): Parsed | null {
  const token = tokens[at];
  if (token === undefined) return null;
  if (token === "oh" || token === "zero") {
    const digit = /^\d$/.test(tokens[at + 1] ?? "") ? Number(tokens[at + 1]) : ONES.get(tokens[at + 1] ?? "");
    return digit === undefined ? null : { value: digit, next: at + 2 };
  }
  const cents = /^\d{1,2}$/.test(token) ? { value: Number(token), next: at + 1 } : readSmall(tokens, at);
  return cents && (saidDollars || cents.value >= 10) ? cents : null;
}

/** One number starting at a token, with its unit and cents, or null. */
function readNumber(tokens: string[], at: number): (Parsed & { unit: HeardNumber["unit"] }) | null {
  const digits = readDigits(tokens[at]);
  const parsed = digits ? { value: digits.value, next: at + 1 } : readWords(tokens, at);
  if (!parsed) return null;
  const scale = digits ? scaleAt(tokens, parsed.next) : undefined;
  let value = parsed.value * (scale ?? 1);
  let next = parsed.next + (scale ? 1 : 0);
  let unit = digits?.unit ?? null;
  if (!unit && readUnit(tokens[next])) unit = readUnit(tokens[next++]);
  if (unit === "percent" || !Number.isInteger(value) || value >= 10_000) return { value, next, unit };
  const cents = readCents(tokens, next, unit === "dollars");
  if (!cents) return { value, next, unit };
  value += cents.value / 100;
  next = cents.next + (readUnit(tokens[cents.next]) === "dollars" ? 1 : 0);
  return { value, next, unit: "dollars" };
}

/** Every number in the text, in the order it was said. */
export function numbersIn(text: string): HeardNumber[] {
  const tokens = text.toLowerCase().match(TOKEN) ?? [];
  const found: HeardNumber[] = [];
  let at = 0;
  while (at < tokens.length) {
    const number = readNumber(tokens, at);
    if (number) found.push({ value: Math.round(number.value * 1e8) / 1e8, unit: number.unit, raw: tokens.slice(at, number.next).join(" ") });
    at = number?.next ?? at + 1;
  }
  return found;
}
