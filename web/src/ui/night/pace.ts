/** How fast the night passes: quickly while nothing happens, slowly through dawn and the low. */

const HOUR = 3_600_000;
const MINUTE = 60_000;

interface Stretch {
  /** Hours after 11 PM at which this stretch ends. */
  until: number;
  minutesPerSecond: number;
}

const STRETCHES: readonly Stretch[] = [
  { until: 3.2, minutesPerSecond: 22 },
  { until: 5.5, minutesPerSecond: 44 },
  { until: 7.7, minutesPerSecond: 27 },
  { until: 8.45, minutesPerSecond: 7 },
  { until: 24, minutesPerSecond: 58 },
];

/** Milliseconds of market time that pass in one millisecond of watching. */
export function paceAt(sinceStart: number): number {
  const hours = sinceStart / HOUR;
  const stretch = STRETCHES.find((item) => hours < item.until) ?? STRETCHES[STRETCHES.length - 1];
  return (stretch.minutesPerSecond * MINUTE) / 1000;
}
