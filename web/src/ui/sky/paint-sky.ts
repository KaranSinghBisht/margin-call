import { type Horizontal, type Observer, siderealDegrees, toHorizontal } from "./astronomy";
import { bodyAt, type BodyName } from "./bodies";
import { css, type Rgb, type SkyColors } from "./palette";
import { awayFrom, type Point, project, type QuietArea, type Viewport } from "./projection";
import starRows from "./stars.json";

const STARS = starRows as [rightAscension: number, declination: number, magnitude: number, colorIndex: number][];
const PLANETS: readonly { name: BodyName; color: Rgb }[] = [
  { name: "venus", color: [255, 252, 240] },
  { name: "jupiter", color: [255, 244, 222] },
  { name: "mars", color: [255, 196, 160] },
  { name: "saturn", color: [250, 236, 200] },
];

export function paintGradient(ctx: CanvasRenderingContext2D, view: Viewport, groundY: number, colors: SkyColors): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, Math.max(groundY, view.height * 0.5));
  gradient.addColorStop(0, css(colors.zenith));
  gradient.addColorStop(0.42, css(colors.upper));
  gradient.addColorStop(0.78, css(colors.lower));
  gradient.addColorStop(1, css(colors.horizon));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, view.width, view.height);
}

/** The faintest star you could see: 4.5 in full night, only the brightest at dawn, none by day. */
function faintestVisible(sunAltitude: number): number {
  if (sunAltitude <= -16) return 4.6;
  return 4.6 - ((sunAltitude + 16) / 14) * 8;
}

function starColor(colorIndex: number): Rgb {
  const warmth = Math.max(0, Math.min(1, (colorIndex + 0.1) / 1.6));
  return [Math.round(205 + 50 * warmth), Math.round(220 + 8 * (1 - warmth)), Math.round(255 - 75 * warmth)];
}

function paintPoint(ctx: CanvasRenderingContext2D, at: Point, magnitude: number, color: Rgb, strength: number): void {
  const radius = Math.max(0.5, 2.5 - magnitude * 0.42);
  if (magnitude < 0.6) {
    const halo = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius * 4.5);
    halo.addColorStop(0, css(color, 0.34 * strength));
    halo.addColorStop(1, css(color, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(at.x - radius * 5, at.y - radius * 5, radius * 10, radius * 10);
  }
  ctx.fillStyle = css(color, strength);
  ctx.beginPath();
  ctx.arc(at.x, at.y, Math.min(radius, 3.4), 0, Math.PI * 2);
  ctx.fill();
}

export interface StarView {
  ms: number;
  observer: Observer;
  sunAltitude: number;
  quiet: QuietArea | null;
}

export function paintStars(ctx: CanvasRenderingContext2D, view: Viewport, { ms, observer, sunAltitude, quiet }: StarView): void {
  const faintest = faintestVisible(sunAltitude);
  if (faintest < -1.5) return;
  const sidereal = siderealDegrees(ms, observer.longitude);
  for (const [rightAscension, declination, magnitude, colorIndex] of STARS) {
    if (magnitude > faintest) break;
    const position = toHorizontal(rightAscension, declination, sidereal, observer.latitude);
    const at = position.altitude > -2 ? project(position, view) : null;
    if (!at || at.x < -5 || at.x > view.width + 5 || at.y < -5) continue;
    const strength = awayFrom(at, quiet) * Math.min(1, (faintest - magnitude) / 2.2) * (0.42 + 0.58 * Math.max(0, 1 - magnitude / 4.6));
    if (strength > 0) paintPoint(ctx, at, magnitude, starColor(colorIndex), strength);
  }
}

export function paintPlanets(ctx: CanvasRenderingContext2D, view: Viewport, { ms, sunAltitude, quiet }: StarView): void {
  const faintest = faintestVisible(sunAltitude);
  for (const { name, color } of PLANETS) {
    const body = bodyAt(name, ms);
    if (!body || body.altitude < 0 || body.magnitude > faintest) continue;
    const at = project(body, view);
    const strength = at ? awayFrom(at, quiet) * Math.min(1, (faintest - body.magnitude) / 2.2) : 0;
    if (at && strength > 0) paintPoint(ctx, at, body.magnitude, color, strength);
  }
}

/** The glow before sunrise, then the sun itself. */
export function paintSun(ctx: CanvasRenderingContext2D, view: Viewport, sun: Horizontal): void {
  const at = project(sun, view);
  if (!at || sun.altitude < -9) return;
  const dawn = Math.max(0, 1 - Math.abs(sun.altitude + 0.5) / 9);
  const reach = view.height * (0.34 + 0.3 * dawn);
  const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, reach);
  glow.addColorStop(0, css([255, 236, 190], 0.5 + 0.35 * dawn));
  glow.addColorStop(0.35, css([255, 214, 160], 0.16 + 0.22 * dawn));
  glow.addColorStop(1, css([255, 214, 160], 0));
  ctx.fillStyle = glow;
  ctx.fillRect(at.x - reach, at.y - reach, reach * 2, reach * 2);
  if (sun.altitude < -0.9) return;
  ctx.fillStyle = css([255, 250, 232]);
  ctx.beginPath();
  ctx.arc(at.x, at.y, Math.max(16, view.height * 0.03), 0, Math.PI * 2);
  ctx.fill();
}

/** A crescent whose lit side faces the sun, wherever the sun is. */
export function paintMoon(ctx: CanvasRenderingContext2D, view: Viewport, ms: number, sun: Horizontal): void {
  const moon = bodyAt("moon", ms);
  const at = moon && moon.altitude > -1 ? project(moon, view) : null;
  if (!moon || !at) return;
  const toSun = project(sun, view) ?? { x: at.x - 1, y: at.y + 1 };
  const radius = Math.max(8, Math.min(13, view.height * 0.0135));
  const day = Math.max(0, Math.min(1, (sun.altitude + 4) / 12));
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(Math.atan2(toSun.y - at.y, toSun.x - at.x));
  ctx.fillStyle = css([255, 250, 232], 0.96 - 0.46 * day);
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
  ctx.ellipse(0, 0, radius * Math.abs(1 - 2 * moon.litFraction), radius, 0, Math.PI / 2, -Math.PI / 2, moon.litFraction < 0.5);
  ctx.fill();
  ctx.restore();
}
