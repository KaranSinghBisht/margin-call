import { NEW_YORK, sunPosition } from "../sky/astronomy";
import { paintGradient, paintMoon, paintPlanets, paintStars, paintSun } from "../sky/paint-sky";
import { skyColors } from "../sky/palette";
import type { QuietArea } from "../sky/projection";
import type { City } from "./city";
import { type Layout, priceToY } from "./layout";
import { paintCity, paintGround, paintNow, paintOldGround, paintPrice } from "./paint-night";

export interface NightFrame {
  now: number;
  /** Liquidation price, or null once there is no position to liquidate. */
  ground: number | null;
  /** The level the ground fell from, and when. */
  oldGround: { price: number; from: number; strength: number } | null;
  showPrice: boolean;
  /** 0 to 1 while the phone rings. */
  pulse: number;
}

/** What only changes when the page does. */
export interface Scene {
  layout: Layout;
  city: City;
  quiet: QuietArea | null;
}

export function paintFrame(ctx: CanvasRenderingContext2D, { layout, city, quiet }: Scene, frame: NightFrame): void {
  const sun = sunPosition(frame.now, NEW_YORK);
  const colors = skyColors(sun.altitude);
  const floor = layout.height - layout.street;
  const groundY = frame.ground === null ? floor : Math.min(floor, priceToY(layout, frame.ground));
  paintGradient(ctx, layout, groundY, colors);
  paintSun(ctx, layout, sun);
  const stars = { ms: frame.now, observer: NEW_YORK, sunAltitude: sun.altitude, quiet };
  paintStars(ctx, layout, stars);
  paintPlanets(ctx, layout, stars);
  paintMoon(ctx, layout, frame.now, sun);
  paintGround(ctx, layout, groundY, colors);
  paintCity(ctx, city, frame.now, colors);
  if (frame.oldGround) paintOldGround(ctx, layout, frame.oldGround.price, frame.oldGround.from, frame.oldGround.strength, colors);
  if (!frame.showPrice) return;
  paintPrice(ctx, layout, frame.now, colors);
  paintNow(ctx, layout, frame.now, frame.ground === null ? null : groundY, frame.pulse, colors);
}
