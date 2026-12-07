import { describe, expect, it } from "vitest";
import liquidations from "../data/liquidations.json";
import { MAX_LIGHTS } from "./gl/shaders";
import type { Clock } from "./gl/run-world";
import { cityScene, isCityPhone, lastScene, morningScene, vaultScene } from "./scenes";
import { BoxList } from "./world/boxes";
import { LIT_WINDOWS } from "./world/city";
import { drive, SCREEN } from "./world/drive";
import { stack } from "./world/market";

const SCENES = {
  city: cityScene,
  morning: morningScene,
  "refused attack": vaultScene({ outcome: "refused", at: 1 }),
  "allowed cut": vaultScene({ outcome: "works", at: 1 }),
  ending: lastScene(() => 1),
};

describe.each(Object.entries(SCENES))("the %s", (_, scene) => {
  it.each([0.46, 1, 1.6, 2.4])("draws only real numbers on a screen %s times as wide as it is tall", (aspect) => {
    for (let seconds = 0; seconds < 6; seconds += 0.37) {
      const { boxes, lights, span, reach } = scene({ seconds, aspect, still: false } satisfies Clock);
      expect(boxes.count).toBeGreaterThan(50);
      expect(boxes.used().every(Number.isFinite)).toBe(true);
      expect(lights.length).toBeLessThanOrEqual(MAX_LIGHTS);
      expect(Math.min(span, reach)).toBeGreaterThan(0);
    }
  });
});

describe("the first screen", () => {
  it("has one lit window for every liquidated wallet, as the words under it say", () => {
    expect(LIT_WINDOWS).toHaveLength(liquidations.untilNoon.wallets);
    expect(new Set(LIT_WINDOWS.map(({ at }) => at.join())).size).toBe(liquidations.untilNoon.wallets);
  });

  it("can tell the phone from the city", () => {
    expect(isCityPhone([0.72, 0.5], 0, 1.6)).toBe(true);
    expect(isCityPhone([0.3, 0.5], 0, 1.6)).toBe(false);
  });
});

describe("the stack of cubes", () => {
  const cubes = (sold: number) => {
    const boxes = new BoxList();
    stack(boxes, 56, 57, sold);
    return boxes.count - 2;
  };

  it("is left with exactly half after the cut", () => {
    expect(cubes(0)).toBe(56);
    expect(cubes(31)).toBe(28);
    expect(cubes(56)).toBe(28);
  });
});

describe("the game on the television", () => {
  it("stays inside the screen", () => {
    for (let seconds = 0; seconds < 20; seconds += 0.31) {
      const boxes = new BoxList();
      drive(boxes, seconds);
      const data = boxes.used();
      for (let at = 0; at < data.length; at += 10) {
        const [y, z, tall, wide] = [data[at + 1], data[at + 2], data[at + 4], data[at + 5]];
        expect(y - tall / 2).toBeGreaterThanOrEqual(SCREEN.bottom - 0.001);
        expect(y + tall / 2).toBeLessThanOrEqual(SCREEN.bottom + SCREEN.tall + 0.001);
        expect(z - wide / 2).toBeGreaterThanOrEqual(SCREEN.from - 0.001);
        expect(z + wide / 2).toBeLessThanOrEqual(SCREEN.from + SCREEN.wide + 0.001);
      }
    }
  });
});
