/** Some countries cost far more to call than others, and the day's limit on calls is about money. */

/** How many of the day's minutes one minute to a mobile phone uses up. */
const WEIGHTS: [prefix: string, weight: number][] = [
  ["+972", 2.2], ["+91", 1], ["+81", 2.2], ["+61", 1.3], ["+55", 1.2], ["+49", 3.8], ["+44", 1], ["+33", 2], ["+1", 1],
];
/** Any other country counts as the most expensive one we know. */
const UNKNOWN = Math.max(...WEIGHTS.map(([, weight]) => weight));

export const minutesFor = (phone: string): number => WEIGHTS.find(([prefix]) => phone.startsWith(prefix))?.[1] ?? UNKNOWN;
