import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HANDSET, HANDSET_DOWN, MARK_FILE, pathOf, SPEAKER, SPEAKER_OFF } from "./glyphs";

describe("the glyphs", () => {
  it.each(Object.entries({ HANDSET, HANDSET_DOWN, SPEAKER, SPEAKER_OFF }))("%s has rows of the same width", (_, glyph) => {
    expect(new Set(glyph.map((row) => row.length)).size).toBe(1);
    expect(glyph.join("")).toMatch(/^[.#]+$/);
  });

  it("draws each run of pixels once", () => {
    expect(pathOf(["##.#", "...."], 1, 2)).toBe("M1 2h2v1h-2zM4 2h1v1h-1z");
  });

  it("shows the same mark in the browser's tab as on the page", () => {
    expect(readFileSync(new URL("../../app/icon.svg", import.meta.url), "utf8")).toBe(MARK_FILE);
  });
});
