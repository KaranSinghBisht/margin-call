import type { Vec3 } from "../gl/view";

const VIOLET: Vec3 = [0.6, 0.27, 1];
const BLUE: Vec3 = [0.1, 0.66, 0.93];
const GREEN: Vec3 = [0.08, 0.88, 0.55];

export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Violet at 0, blue halfway, green at 1. The same colours as the tears and the bands of dots. */
export function spectrum(t: number): Vec3 {
  const share = Math.max(0, Math.min(1, t));
  return share < 0.5 ? mix3(VIOLET, BLUE, share * 2) : mix3(BLUE, GREEN, share * 2 - 1);
}
