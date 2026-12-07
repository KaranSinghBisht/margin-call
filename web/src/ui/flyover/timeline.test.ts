import { describe, expect, it } from "vitest";
import { NIGHT_START } from "../night/night-data";
import { CALL_AT } from "../night/replay";
import { pictureAt } from "./scene";
import { BEATS, beat, clockAt, framingAt, speaking } from "./timeline";

const STEPS = 2_000;
const along = Array.from({ length: STEPS + 1 }, (_, index) => index / STEPS);

describe("the flight", () => {
  it("visits the beats in order, with time to travel in between", () => {
    expect(BEATS[0].from).toBe(0);
    expect(BEATS[BEATS.length - 1].to).toBe(1);
    for (const [index, beat] of BEATS.entries()) {
      expect(beat.to).toBeGreaterThan(beat.from);
      if (index > 0) expect(beat.from - BEATS[index - 1].to).toBeGreaterThan(0.039);
    }
  });

  it.each([0.46, 1, 1.6, 2.4])("never jumps on a screen %s times as wide as it is tall", (aspect) => {
    let before = framingAt(0, aspect);
    for (const at of along) {
      const now = framingAt(at, aspect);
      const moved = Math.hypot(...now.target.map((value, axis) => value - before.target[axis]));
      expect(moved).toBeLessThan(6);
      expect(Math.abs(now.span - before.span)).toBeLessThan(3);
      before = now;
    }
  });

  it("shows every caption, and never two at once", () => {
    const heard = along.map(speaking).filter((name) => name !== null);
    expect([...new Set(heard)]).toEqual(BEATS.map(({ name }) => name));
    for (const [index, { to }] of BEATS.slice(0, -1).entries()) expect(speaking((to + BEATS[index + 1].from) / 2)).toBeNull();
  });

  it("starts at 11 PM and rings at the minute the replay did", () => {
    expect(clockAt(0)).toBe(NIGHT_START);
    expect(clockAt(beat("ring").from)).toBe(CALL_AT.t);
  });

  it("draws only real numbers", () => {
    for (const at of along.filter((_, index) => index % 50 === 0)) {
      const { boxes, lights } = pictureAt(at, at * 90, 1.6);
      expect(boxes.used().every(Number.isFinite)).toBe(true);
      expect(lights.length).toBeLessThanOrEqual(14);
    }
  });
});
