/** Numbers rounded for the ear: "$355", "about $1,200", "66 dollars 91", "4.9 percent". */

const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function group(value: number): string {
  return grouped.format(value);
}

/** Drops trailing zeros: 28.0 → "28", 0.50 → "0.5". */
export function trim(value: number, decimals: number): string {
  return value.toFixed(decimals).replace(/\.?0+$/, "");
}

function significant(value: number, digits: number): number {
  if (value === 0) return 0;
  const factor = 10 ** (digits - 1 - Math.floor(Math.log10(Math.abs(value))));
  return Math.round(value * factor) / factor;
}

/** Rounds to the nearest hundred up to 100k, then to the nearest thousand. */
function roundMoney(abs: number): number {
  if (abs < 1_000) return Math.round(abs);
  if (abs < 100_000) return Math.round(abs / 100) * 100;
  if (abs < 1_000_000) return Math.round(abs / 1_000) * 1_000;
  return significant(abs, 3);
}

/** A dollar amount without a sign: "$355", "about $1,200", "$1.20", "40 cents". */
export function money(usd: number): string {
  const abs = Math.abs(usd);
  if (abs < 0.995) {
    const cents = Math.round(abs * 100);
    return cents === 0 ? "$0" : cents === 1 ? "1 cent" : `${cents} cents`;
  }
  if (abs < 9.995) return `$${abs.toFixed(2).replace(/\.00$/, "")}`;
  const rounded = roundMoney(abs);
  const text =
    rounded >= 1_000_000 ? `$${trim(rounded / 1_000_000, 2)} million` : `$${group(rounded)}`;
  const exact = Math.abs(rounded - abs) < 0.5;
  return exact ? text : `about ${text}`;
}

/** A market price. Keeps the digits that matter at its size. */
export function price(value: number): string {
  if (value >= 1_000) return `$${group(value)}`;
  if (value >= 100) return `${group(value)} dollars`;
  if (value >= 1) return dollarsAndCents(value);
  if (value <= 0) return "zero";
  const cents = value * 100;
  if (cents >= 1) return `${trim(significant(cents, 3), 1)} cents`;
  return `${trim(significant(cents, 2), 6)} cents`;
}

function dollarsAndCents(value: number): string {
  const totalCents = Math.round(value * 100);
  const dollars = Math.floor(totalCents / 100);
  const cents = totalCents % 100;
  const unit = dollars === 1 ? "dollar" : "dollars";
  if (cents === 0) return `${dollars} ${unit}`;
  return `${dollars} ${unit} ${cents < 10 ? `oh ${cents}` : cents}`;
}

/** "4.9 percent", "12 percent", "0.8 percent". */
export function percent(value: number): string {
  const abs = Math.abs(value);
  if (abs > 0 && abs < 0.05) return "less than 0.1 percent";
  if (abs >= 10) return `${Math.round(abs)} percent`;
  return `${trim(abs, 1)} percent`;
}

/** An asset amount with its name: "28 SOL", "0.5 BTC", "about 1.2 million BONK". */
export function amount(size: number, name: string): string {
  if (size >= 1_000_000) return `about ${trim(size / 1_000_000, 1)} million ${name}`;
  if (size >= 1_000) {
    const exact = Number.isInteger(size) && size < 10_000;
    return exact ? `${group(size)} ${name}` : `about ${group(significant(size, 3))} ${name}`;
  }
  if (size >= 100) return `${trim(size, 1)} ${name}`;
  return `${trim(significant(size, 3), 4)} ${name}`;
}

/** "an hour", "30 minutes", "1 minute". */
export function duration(minutes: number): string {
  if (minutes === 60) return "an hour";
  if (minutes === 30) return "half an hour";
  return minutes === 1 ? "1 minute" : `${Math.round(minutes)} minutes`;
}
