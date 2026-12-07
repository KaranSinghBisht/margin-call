/** What calls from our US number to mobile phones cost, by country. Twilio's prices per minute on December 7, 2026. */

import { minuteCost } from "@/core/plans";

const CARRIER_USD: [prefix: string, usd: number][] = [
  ["+972", 0.1868], ["+91", 0.0496], ["+81", 0.185], ["+61", 0.075], ["+55", 0.0663], ["+49", 0.3763], ["+44", 0.0305], ["+33", 0.1603], ["+1", 0.014],
];
/** Any other country counts as the most expensive one we know. */
const UNKNOWN_USD = Math.max(...CARRIER_USD.map(([, usd]) => usd));

/** How many of the day's minutes one minute to this phone uses up. The day's limit is about money, and was set for calls to India. */
export function minutesFor(phone: string): number {
  const usd = CARRIER_USD.find(([prefix]) => phone.startsWith(prefix))?.[1] ?? UNKNOWN_USD;
  return Math.max(1, minuteCost(usd) / minuteCost());
}
