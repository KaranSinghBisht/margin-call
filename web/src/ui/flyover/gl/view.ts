/** A fixed isometric camera: it never turns, it only slides and zooms. */

export type Vec3 = readonly [number, number, number];

const DIAGONAL = Math.SQRT1_2;
const TILT = Math.atan(Math.SQRT1_2);

export const RIGHT: Vec3 = [DIAGONAL, 0, -DIAGONAL];
export const UP: Vec3 = [-Math.sin(TILT) * DIAGONAL, Math.cos(TILT), -Math.sin(TILT) * DIAGONAL];
export const TOWARD: Vec3 = [Math.cos(TILT) * DIAGONAL, Math.sin(TILT), Math.cos(TILT) * DIAGONAL];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface Framing {
  target: Vec3;
  span: number;
  shift: readonly [number, number];
}

/** Where a point in the world lands on the screen, as a share of its width and height from the top left. */
export function toScreen(point: Vec3, { target, span, shift }: Framing, aspect: number): [number, number] {
  const p: Vec3 = [point[0] - target[0], point[1] - target[1], point[2] - target[2]];
  return [(dot(p, RIGHT) / span / aspect + shift[0] + 1) / 2, (1 - (dot(p, UP) / span + shift[1])) / 2];
}
