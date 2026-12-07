import type { Light, Picture } from "./gl/renderer";
import type { Vec3 } from "./gl/view";
import { beat, between, clockAt, framingAt, ROOMS, STACK, within } from "./timeline";
import { BoxList } from "./world/boxes";
import { CODER_PHONE, coderLights, coderRoom } from "./world/coder";
import { GAMER_PHONE, gamerLights, gamerRoom } from "./world/gamer";
import { type Clearing, ground } from "./world/ground";
import { chart, CHART_LENGTH, chartHead, stack } from "./world/market";
import { type PhoneState, ROOM } from "./world/room";
import { SLEEPER_PHONE, sleeperLights, sleeperRoom, type SleeperState } from "./world/sleeper";

type Person = "sleeper" | "coder" | "gamer";

export const SOL = 56;
export const CLEARINGS: readonly Clearing[] = [
  ...Object.values(ROOMS).map(([x, , z]) => ({ x: x - 2, z: z - 2, width: ROOM + 4, depth: ROOM + 4 })),
  { x: STACK[0] - 2, z: STACK[2] - 2, width: 15, depth: 10 },
  { x: -30, z: -32, width: CHART_LENGTH + 16, depth: 8 },
];

/** All three phones ring at once. Each stops when its owner picks up. */
function callOf(person: Person, at: number, seconds: number): Omit<PhoneState, "rest" | "ear"> {
  const { from, to } = beat("ring");
  const rings = between(at, from - 0.02, from);
  const lifted = between(within(person, at), 0.02, 0.16);
  const boldness = 1 + between(at, from - 0.02, from) * (1 - between(at, to, to + 0.04)) * 1.6;
  return { ringing: rings * (lifted > 0 ? 0.55 : 1), lifted, seconds, boldness };
}

function statesAt(at: number, seconds: number): { sleeper: SleeperState; coder: PhoneState; gamer: PhoneState } {
  return {
    sleeper: { phone: { ...SLEEPER_PHONE, ...callOf("sleeper", at, seconds) }, lamp: 1 - between(within("sleep", at), 0.45, 0.6) },
    coder: { ...CODER_PHONE, ...callOf("coder", at, seconds) },
    gamer: { ...GAMER_PHONE, ...callOf("gamer", at, seconds) },
  };
}

export const moved = (lights: Light[], [x, y, z]: Vec3): Light[] => lights.map((light) => ({ ...light, at: [light.at[0] + x, light.at[1] + y, light.at[2] + z] }));

const boxes = new BoxList();

/** Everything in view for one scroll position and one moment. */
export function pictureAt(at: number, seconds: number, aspect: number): Picture {
  const framing = framingAt(at, aspect);
  const { sleeper, coder, gamer } = statesAt(at, seconds);
  const now = clockAt(at);
  const falling = between(within("crash", at), 0, 0.85);
  const reach = Math.max(92, framing.span * Math.max(1, aspect) * 1.25);
  boxes.clear();
  ground(boxes, framing.target, reach, at, CLEARINGS);
  boxes.from(STACK, () => stack(boxes, SOL, 8 + between(within("position", at), 0, 0.8) * (SOL - 7), between(within("sleeper", at), 0.6, 0.85) * (SOL / 2 + 3)));
  boxes.from(ROOMS.sleeper, () => sleeperRoom(boxes, sleeper));
  boxes.from(ROOMS.coder, () => coderRoom(boxes, coder));
  boxes.from(ROOMS.gamer, () => gamerRoom(boxes, gamer));
  if (at > beat("game").to) chart(boxes, now, falling);
  const head = chartHead(now);
  return {
    ...framing,
    boxes,
    reach,
    seconds,
    lights: [
      ...moved(sleeperLights(sleeper), ROOMS.sleeper),
      ...moved(coderLights(coder), ROOMS.coder),
      ...moved(gamerLights(gamer), ROOMS.gamer),
      { at: [STACK[0] + 8, 12, STACK[2] + 14], reach: 34, color: [0.5, 0.45, 0.95] },
      { at: [head[0], head[1] + 5, head[2] + 9], reach: 44, color: [1.1 * falling, 0.25 * falling, 0.35 * falling] },
    ],
    ambient: [0.5, 0.54, 0.74],
    moon: [0.2, 0.24, 0.36],
    glow: 0.85,
    alarm: between(within("crash", at), 0.15, 0.75) * (1 - between(within("ring", at), 0, 0.8)) * 0.85,
  };
}
