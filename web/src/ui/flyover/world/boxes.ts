import type { Vec3 } from "../gl/view";

export const FLOATS_PER_BOX = 10;

const cache = new Map<string, Vec3>();

/** "#rrggbb" as three numbers from 0 to 1. */
export function rgb(hex: string): Vec3 {
  const known = cache.get(hex);
  if (known) return known;
  const value = Number.parseInt(hex.slice(1), 16);
  const color: Vec3 = [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
  cache.set(hex, color);
  return color;
}

/**
 * Every box in the picture, in one array the graphics card can read. `add` takes the corner nearest zero and the size. A glow of 1
 * ignores the lights, and more than 1 is brighter than its colour.
 */
export class BoxList {
  count = 0;
  private data = new Float32Array(FLOATS_PER_BOX * 4096);
  private origin: Vec3 = [0, 0, 0];

  clear(): void {
    this.count = 0;
    this.origin = [0, 0, 0];
  }

  /** Everything added inside `build` is measured from `origin`. */
  from(origin: Vec3, build: () => void): void {
    const before = this.origin;
    this.origin = [before[0] + origin[0], before[1] + origin[1], before[2] + origin[2]];
    build();
    this.origin = before;
  }

  add(x: number, y: number, z: number, w: number, h: number, d: number, color: string | Vec3, glow = 0): void {
    if (w <= 0 || h <= 0 || d <= 0) return;
    const start = this.count * FLOATS_PER_BOX;
    if (start + FLOATS_PER_BOX > this.data.length) this.grow();
    const [ox, oy, oz] = this.origin;
    const [r, g, b] = typeof color === "string" ? rgb(color) : color;
    this.data.set([ox + x + w / 2, oy + y + h / 2, oz + z + d / 2, w, h, d, r, g, b, glow], start);
    this.count++;
  }

  used(): Float32Array {
    return this.data.subarray(0, this.count * FLOATS_PER_BOX);
  }

  private grow(): void {
    const bigger = new Float32Array(this.data.length * 2);
    bigger.set(this.data);
    this.data = bigger;
  }
}
