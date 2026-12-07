/** "Call me every two hours", "stop the updates". */

import { numbersIn } from "./numbers";

const CALLS = /\b((call|calling|ring|ringing|phone|update|updating|brief|ping) me|check in (on|with) me|give me (a (call|ring)|updates?|an update)|updates|check ins|hourly calls?)\b/;
const EVERY = /\b(?:every|each) (?<many>(?:[a-z0-9.]+ ){0,3}?)(?<unit>hours?|hrs?|minutes?|mins?)\b|\bhourly\b|\bonce an hour\b/;
const STOP = /\b(stop|no more|cancel|end|quit|turn off|switch off|dont|do not)\b/;
const THE_UPDATES = /\b(updates|check ins|(hourly|regular|update) calls|calling me)\b/;
/** "Stop the updates and close it": the trade matters more, and it's read back anyway. */
const A_TRADE = /\b(close|cut|sell|exit|buy|short)\b/;
const A_QUESTION = /^((so|and|ok|okay|but|well|hey) )*(what|whats|how|why|when|do|does|did|is|are|if)\b/;
const VAGUE: [RegExp, number][] = [[/^half( an| a)?$/, 0.5], [/^(other|second|couple( of)?)$/, 2], [/^few$/, 3]];

/** How many hours apart they want our calls, `null` to stop them, or undefined when it's about something else. */
export function updatesIn(text: string): number | null | undefined {
  if (A_TRADE.test(text)) return undefined;
  const every = EVERY.exec(text);
  if (STOP.test(text) && (THE_UPDATES.test(text) || (every && CALLS.test(text)))) return null;
  if (!every || !CALLS.test(text) || A_QUESTION.test(text)) return undefined;
  const many = every.groups?.many?.trim() ?? "";
  const amount = VAGUE.find(([pattern]) => pattern.test(many))?.[1] ?? numbersIn(many)[0]?.value ?? 1;
  return every.groups?.unit?.startsWith("m") ? amount / 60 : amount;
}
