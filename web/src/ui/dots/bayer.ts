/** An ordered pattern, so that edges dissolve into dots instead of fading. One look for everything made of pixels. */
export const BAYER: readonly number[] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((step) => (step + 0.5) / 16);

/** True when a dot belongs here, at a density between 0 and 1. */
export const isDot = (column: number, row: number, density: number) => density > BAYER[(column & 3) + 4 * (row & 3)];
