/** The same world, seen from outside the flight: the first screen, the next morning, the stolen key and the last screen. */

import type { Picture } from "./gl/renderer";
import type { Clock } from "./gl/run-world";
import type { Framing, Vec3 } from "./gl/view";
import { CLEARINGS, moved, SOL } from "./scene";
import { beat, between, ROOMS, shiftOf, spanOf, STACK } from "./timeline";
import { barrier } from "./world/barrier";
import { bigPhone, isOnPhone } from "./world/big-phone";
import { BoxList } from "./world/boxes";
import { buildings, CITY_REACH, isRinging, streets } from "./world/city";
import { CODER_PHONE, coderLights, coderRoom } from "./world/coder";
import { GAMER_PHONE, gamerLights, gamerRoom } from "./world/gamer";
import { ground } from "./world/ground";
import { stack } from "./world/market";
import { SLEEPER_PHONE, sleeperLights, sleeperRoom } from "./world/sleeper";

const NIGHT = { ambient: [0.5, 0.54, 0.74], moon: [0.2, 0.24, 0.36], glow: 0.85, alarm: 0 } as const;
const NO_CALL = { ringing: 0, lifted: 0, boldness: 1 };

const reachOf = (span: number, aspect: number) => Math.max(92, span * Math.max(1, aspect) * 1.25);

/** On a tall screen the words are above the phone, not beside it. */
function cityFraming(seconds: number, aspect: number): Framing {
  const drift = Math.sin(seconds * 0.16) * 3;
  const target: Vec3 = [drift, 24, -drift];
  return aspect > 1 ? { target, span: Math.max(39, 66 / aspect), shift: [0.45, -0.04] } : { target, span: Math.max(96, 44 / aspect), shift: [0, -0.62] };
}

const cityBoxes = new BoxList();

export function cityScene({ seconds, aspect }: Clock): Picture {
  const ringing = isRinging(seconds);
  cityBoxes.clear();
  streets(cityBoxes, seconds);
  buildings(cityBoxes);
  bigPhone(cityBoxes, ringing, seconds);
  const strength = ringing ? 1.5 : 0.8;
  return {
    ...NIGHT,
    ...cityFraming(seconds, aspect),
    // Harder moonlight than in the rooms, so that every building shows three sides.
    ambient: [0.3, 0.33, 0.48],
    moon: [0.62, 0.66, 0.95],
    boxes: cityBoxes,
    reach: CITY_REACH,
    seconds,
    lights: [
      { at: [0, 20, 26], reach: 74, color: [strength, strength * 0.64, strength * 0.2] },
      { at: [-60, 50, -60], reach: 130, color: [0.4, 0.2, 0.8] },
      { at: [70, 40, -40], reach: 120, color: [0.1, 0.45, 0.6] },
    ],
  };
}

export const isCityPhone = (point: readonly [number, number], seconds: number, aspect: number) => isOnPhone(point, cityFraming(seconds, aspect), aspect);

const morningBoxes = new BoxList();

/** The sleeper's room at noon, with what's left of the position next to it. */
export function morningScene({ seconds, aspect }: Clock): Picture {
  const span = spanOf(beat("sleeper"), aspect);
  const target = beat("sleeper").look;
  const reach = reachOf(span, aspect);
  const sleeper = { phone: { ...SLEEPER_PHONE, ...NO_CALL, seconds }, lamp: 0, awake: 1, day: true };
  morningBoxes.clear();
  ground(morningBoxes, target, reach, 1 + seconds * 0.004, CLEARINGS, true);
  morningBoxes.from(STACK, () => stack(morningBoxes, SOL, SOL + 1, SOL));
  morningBoxes.from(ROOMS.sleeper, () => sleeperRoom(morningBoxes, sleeper));
  return { target, span, shift: shiftOf(aspect), boxes: morningBoxes, reach, seconds, lights: [], ambient: [0.86, 0.86, 0.9], moon: [0.46, 0.4, 0.28], glow: 0.7, alarm: 0, day: true };
}

export interface Attack {
  outcome: "idle" | "refused" | "works";
  /** When it was tried, on the same clock as the scene. */
  at: number;
}

const vaultBoxes = new BoxList();

/** The stack of cubes on its own, for somebody to attack. */
export function vaultScene({ outcome, at }: Attack): (clock: Clock) => Picture {
  return ({ seconds, aspect, still }) => {
    const since = still ? 0.6 : seconds - at;
    const raised = outcome === "refused" ? between(since, 0, 0.12) * (1 - between(since, 1.5, 2.1)) : 0;
    const sold = outcome === "works" ? (still ? 1 : between(since, 0.1, 1.5)) * (SOL / 2 + 3) : 0;
    const target: Vec3 = [4.5, 8, 2];
    const span = Math.max(23, 27 / aspect);
    // An island: it has dissolved before it reaches the edge of the picture.
    const reach = Math.min(1.45, aspect) * span * 1.04;
    vaultBoxes.clear();
    ground(vaultBoxes, target, reach, seconds * 0.012, [{ x: -10, z: -10, width: 32, depth: 28 }]);
    stack(vaultBoxes, SOL, SOL + 1, sold);
    barrier(vaultBoxes, raised);
    const red = raised * 1.3;
    return {
      ...NIGHT,
      target,
      span,
      shift: [0, 0.14],
      boxes: vaultBoxes,
      reach,
      seconds,
      lights: [
        { at: [10, 14, 16], reach: 36, color: [0.5, 0.45, 0.95] },
        { at: [5, 12, 18], reach: 46, color: [red, red * 0.2, red * 0.3] },
      ],
      glow: 0,
    };
  };
}

const lastBoxes = new BoxList();

/** All three rooms at once. Their phones ring for as long as `ringing` says. */
export function lastScene(ringing: () => number): (clock: Clock) => Picture {
  return ({ seconds, aspect }) => {
    const call = { ringing: ringing(), lifted: 0, boldness: 1.6, seconds };
    const sleeper = { phone: { ...SLEEPER_PHONE, ...call }, lamp: 1 };
    const [coder, gamer] = [{ ...CODER_PHONE, ...call }, { ...GAMER_PHONE, ...call }];
    const target: Vec3 = [54, 0, 8];
    const span = spanOf({ wide: aspect > 1 ? 56 : 54, tall: aspect > 1 ? 50 : 46 }, aspect);
    const reach = reachOf(span, aspect);
    lastBoxes.clear();
    ground(lastBoxes, target, reach, seconds * 0.012, CLEARINGS.slice(0, 4));
    lastBoxes.from(STACK, () => stack(lastBoxes, SOL, SOL + 1, 0));
    lastBoxes.from(ROOMS.sleeper, () => sleeperRoom(lastBoxes, sleeper));
    lastBoxes.from(ROOMS.coder, () => coderRoom(lastBoxes, coder));
    lastBoxes.from(ROOMS.gamer, () => gamerRoom(lastBoxes, gamer));
    const lights = [...moved(sleeperLights(sleeper), ROOMS.sleeper), ...moved(coderLights(coder), ROOMS.coder), ...moved(gamerLights(gamer), ROOMS.gamer)];
    return { ...NIGHT, target, span, shift: aspect > 1 ? [0.42, 0] : [0, 0.48], boxes: lastBoxes, reach, seconds, lights };
  };
}
