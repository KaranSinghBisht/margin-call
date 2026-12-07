import data from "./bodies.json";
import type { Horizontal } from "./astronomy";

export type BodyName = keyof typeof data.bodies;

export interface Body extends Horizontal {
  magnitude: number;
  litFraction: number;
}

/** Position of the moon or a planet over New York that night, read from NASA JPL's table. Null outside the table. */
export function bodyAt(name: BodyName, ms: number): Body | null {
  const body = data.bodies[name];
  const position = (ms - data.startMs) / data.stepMs;
  const index = Math.floor(position);
  if (index < 0 || index >= body.altitude.length - 1) return null;
  const t = position - index;
  const between = (values: number[]) => values[index] + (values[index + 1] - values[index]) * t;
  return {
    altitude: between(body.altitude),
    azimuth: between(body.azimuth),
    magnitude: body.magnitude,
    litFraction: body.litPercent / 100,
  };
}
