import { MARK } from "./glyphs";

export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${MARK.size} ${MARK.size}`} shapeRendering="crispEdges" aria-hidden focusable="false">
      <path fill={MARK.amber} d={MARK.key} />
      <path fill={MARK.ink} d={MARK.handset} />
    </svg>
  );
}
