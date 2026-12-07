import { css, type SkyColors } from "../sky/palette";
import type { City } from "./city";
import { type Layout, priceToY, timeToX } from "./layout";
import { markAt, PRICE_LINE } from "./night-data";

const WINDOW_LIT = "#ffd27a";
const FLASH_MS = 9 * 60_000;

function tracePrice(ctx: CanvasRenderingContext2D, layout: Layout, now: number): void {
  ctx.beginPath();
  PRICE_LINE.forEach((point, index) => {
    if (point.ms > now) return;
    const [x, y] = [timeToX(layout, point.ms), priceToY(layout, point.price)];
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(timeToX(layout, now), priceToY(layout, markAt(now)));
}

/** The line is drawn twice, dark and light, so it stays readable in every sky. */
export function paintPrice(ctx: CanvasRenderingContext2D, layout: Layout, now: number, colors: SkyColors): void {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  tracePrice(ctx, layout, now);
  ctx.strokeStyle = css(colors.casing, 0.55);
  ctx.lineWidth = 6.5;
  ctx.stroke();
  ctx.strokeStyle = css(colors.line);
  ctx.lineWidth = 2.6;
  ctx.stroke();
}

export function paintGround(ctx: CanvasRenderingContext2D, layout: Layout, groundY: number, colors: SkyColors): void {
  ctx.fillStyle = css(colors.ground);
  ctx.fillRect(0, groundY, layout.width, layout.height - groundY);
}

/** Where the ground was before the cut. */
export function paintOldGround(ctx: CanvasRenderingContext2D, layout: Layout, price: number, from: number, strength: number, colors: SkyColors): void {
  const y = priceToY(layout, price);
  ctx.save();
  ctx.setLineDash([2, 7]);
  ctx.lineCap = "round";
  ctx.lineWidth = 2;
  ctx.strokeStyle = css(colors.line, 0.75 * strength);
  ctx.beginPath();
  ctx.moveTo(timeToX(layout, from), y);
  ctx.lineTo(layout.width, y);
  ctx.stroke();
  ctx.restore();
}

export function paintCity(ctx: CanvasRenderingContext2D, city: City, now: number, colors: SkyColors): void {
  ctx.fillStyle = css(colors.ground);
  for (const building of city.buildings) ctx.fillRect(building.x, building.y, building.width, building.height);
  for (const window of city.windows) {
    const since = now - window.goesDarkAt;
    if (since < 0) {
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = WINDOW_LIT;
    } else {
      ctx.globalAlpha = since < FLASH_MS ? 1 - 0.78 * (since / FLASH_MS) : 0.22;
      ctx.fillStyle = since < FLASH_MS ? "#ff8a66" : "#7f90cf";
    }
    ctx.fillRect(window.x, window.y, window.width, window.height);
  }
  ctx.globalAlpha = 1;
}

/** The dot at the end of the line, and a plumb line down to the ground: the room left before liquidation. */
export function paintNow(ctx: CanvasRenderingContext2D, layout: Layout, now: number, groundY: number | null, pulse: number, colors: SkyColors): void {
  const [x, y] = [timeToX(layout, now), priceToY(layout, markAt(now))];
  if (groundY !== null && groundY > y) {
    ctx.strokeStyle = css(colors.line, 0.6);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, groundY);
    ctx.stroke();
  }
  if (pulse > 0) {
    for (const delay of [0, 0.35]) {
      const spread = Math.max(0, (pulse - delay) / (1 - delay));
      ctx.strokeStyle = `rgb(255 210 122 / ${spread > 0 ? 0.95 * (1 - spread) : 0})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 8 + spread * 52, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.fillStyle = css(colors.line);
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fill();
}
