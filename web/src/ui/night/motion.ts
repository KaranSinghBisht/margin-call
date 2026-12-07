/** Small promise-based animation helpers. Every one of them ends early, without throwing, when the signal is aborted. */

export type Ease = (t: number) => number;

export const linear: Ease = (t) => t;
export const easeInOut: Ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOut: Ease = (t) => 1 - (1 - t) ** 3;

export function tween(from: number, to: number, ms: number, ease: Ease, signal: AbortSignal, onValue: (value: number) => void): Promise<void> {
  return new Promise((resolve) => {
    if (ms <= 0 || signal.aborted) {
      if (!signal.aborted) onValue(to);
      resolve();
      return;
    }
    const started = performance.now();
    const step = (time: number) => {
      if (signal.aborted) return resolve();
      const t = Math.max(0, Math.min(1, (time - started) / ms));
      onValue(from + (to - from) * ease(t));
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return tween(0, 1, ms, linear, signal, () => undefined);
}
