import { type Glyph, pathOf } from "./glyphs";

/** A glyph as wide as the text around it is tall. */
export function Pixels({ glyph }: { glyph: Glyph }) {
  const [wide, tall] = [glyph[0].length, glyph.length];
  return (
    <svg viewBox={`0 0 ${wide} ${tall}`} style={{ width: "1em", height: `${tall / wide}em` }} fill="currentColor" shapeRendering="crispEdges" aria-hidden focusable="false">
      <path d={pathOf(glyph)} />
    </svg>
  );
}
