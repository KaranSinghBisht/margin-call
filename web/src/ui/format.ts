const NEW_YORK_TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
const NEW_YORK_DAY = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/New_York" });
const PRICE = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const WHOLE = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** 2:10 AM */
export function clockTime(ms: number): string {
  return NEW_YORK_TIME.format(ms);
}

/** Thursday, December 3 */
export function calendarDay(ms: number): string {
  return NEW_YORK_DAY.format(ms);
}

/** Finer steps for cheaper coins: $66.89, $0.003214. */
export function price(value: number): string {
  if (Math.abs(value) >= 1) return PRICE.format(value);
  return `$${value.toPrecision(4)}`;
}

export function dollars(value: number): string {
  return WHOLE.format(value);
}

/** +$120 or −$45 */
export function result(usd: number): string {
  return `${usd < 0 ? "−" : "+"}${dollars(Math.abs(usd))}`;
}

export function percent(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

export function quantity(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: value < 1 ? 4 : 2 });
}
