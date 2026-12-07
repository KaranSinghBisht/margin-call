import { type Observer, sunPosition } from "../sky/astronomy";
import { paintGradient, paintStars, paintSun } from "../sky/paint-sky";
import { css, skyColors } from "../sky/palette";
import type { QuietArea, Viewport } from "../sky/projection";

/** Height of the ground in pixels. The stylesheet leaves the same room under the positions. */
export const GROUND_HEIGHT = 84;

/** A rough place for the visitor, from their clock alone, so the sky matches the time where they are. */
function observerFromClock(now: Date): Observer {
  return { latitude: 30, longitude: -now.getTimezoneOffset() / 4 };
}

/** Today's sky. Returns the height of the sun, which decides whether words on it should be light or dark. */
export function paintSkyNow(canvas: HTMLCanvasElement, view: Viewport, now: Date, quiet: QuietArea | null): number {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(view.width * ratio);
  canvas.height = Math.round(view.height * ratio);
  const context = canvas.getContext("2d");
  const observer = observerFromClock(now);
  const sun = sunPosition(now.getTime(), observer);
  if (!context) return sun.altitude;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const colors = skyColors(sun.altitude);
  const groundY = view.height - GROUND_HEIGHT;
  paintGradient(context, view, groundY, colors);
  paintSun(context, view, sun);
  paintStars(context, view, { ms: now.getTime(), observer, sunAltitude: sun.altitude, quiet });
  context.fillStyle = css(colors.ground);
  context.fillRect(0, groundY, view.width, view.height - groundY);
  return sun.altitude;
}
