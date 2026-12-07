/** The pictures that Margin Call is recognised by, one character per pixel. The same handset is on the phone in the city. */

export type Glyph = readonly string[];

export const HANDSET: Glyph = [
  ".##.......",
  "####......",
  "####......",
  "###.......",
  "###.......",
  ".###......",
  "..###..##.",
  "...#######",
  "....######",
  ".....####.",
];

export const HANDSET_DOWN: Glyph = [
  "..########..",
  ".##########.",
  "####....####",
  "####....####",
  ".##......##.",
];

export const SPEAKER: Glyph = [
  "....#.......",
  "...##.....#.",
  "..###..#...#",
  "#####...#..#",
  "#####...#..#",
  "#####...#..#",
  "#####...#..#",
  "..###..#...#",
  "...##.....#.",
  "....#.......",
];

export const SPEAKER_OFF: Glyph = [
  "....#.......",
  "...##.......",
  "..###.......",
  "#####..#...#",
  "#####...#.#.",
  "#####....#..",
  "#####...#.#.",
  "..###..#...#",
  "...##.......",
  "....#.......",
];

/** Every run of pixels in a row, as one SVG path. */
export function pathOf(glyph: Glyph, left = 0, top = 0): string {
  return glyph.flatMap((row, line) => [...row.matchAll(/#+/g)].map((run) => `M${left + run.index} ${top + line}h${run[0].length}v1h-${run[0].length}z`)).join("");
}

/** A key with its corners knocked out, 16 pixels wide: every pixel stays sharp at 16, 32 and 48. */
export const MARK = {
  size: 16,
  key: "M2 0h12v2h2v12h-2v2h-12v-2h-2v-12h2z",
  handset: pathOf(HANDSET, 3, 3),
  amber: "#ffb02e",
  ink: "#142050",
} as const;

/** The file that browsers show in a tab. A test keeps `app/icon.svg` equal to it. */
export const MARK_FILE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK.size} ${MARK.size}" shape-rendering="crispEdges"><path fill="${MARK.amber}" d="${MARK.key}"/><path fill="${MARK.ink}" d="${MARK.handset}"/></svg>\n`;
