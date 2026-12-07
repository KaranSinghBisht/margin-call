import type { Horizontal } from "./astronomy";

const RAD = Math.PI / 180;

/** Looking southeast, where the sun comes up, a little above the horizon. Stereographic, so constellations keep their shape. */
const FACING = 120;
const TILT = 30 * RAD;

export interface Viewport {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Where words are. Stars fade out around them, because a star beside a letter looks like dirt. */
export interface QuietArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const FADE = 26;

/** 0 inside the area, 1 well away from it. */
export function awayFrom(at: Point, area: QuietArea | null): number {
  if (!area) return 1;
  const dx = Math.max(area.left - at.x, 0, at.x - area.right);
  const dy = Math.max(area.top - at.y, 0, at.y - area.bottom);
  return Math.min(1, Math.hypot(dx, dy) / FADE);
}

/** The part of a drawing covered by the words on top of it. */
export function quietAreaOf(words: Element | null, root: Element): QuietArea | null {
  if (!words) return null;
  const [inner, outer] = [words.getBoundingClientRect(), root.getBoundingClientRect()];
  if (!inner.width || !inner.height) return null;
  return { left: inner.left - outer.left, top: inner.top - outer.top, right: inner.right - outer.left, bottom: inner.bottom - outer.top };
}

/** Returns null for anything behind the viewer. */
export function project(position: Horizontal, view: Viewport): Point | null {
  const altitude = position.altitude * RAD;
  const turn = (position.azimuth - FACING) * RAD;
  const toward = Math.sin(TILT) * Math.sin(altitude) + Math.cos(TILT) * Math.cos(altitude) * Math.cos(turn);
  if (toward < -0.2) return null;
  const scale = (view.height * 0.86) / (1 + toward);
  return {
    x: view.width / 2 + scale * 2 * Math.cos(altitude) * Math.sin(turn),
    y: view.height * 0.5 - scale * 2 * (Math.cos(TILT) * Math.sin(altitude) - Math.sin(TILT) * Math.cos(altitude) * Math.cos(turn)),
  };
}
