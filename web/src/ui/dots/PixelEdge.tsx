import { useId } from "react";
import { isDot } from "./bayer";
import styles from "./gradient.module.css";

const CELL = 8;
const ROWS = 12;
const COLUMNS = 4;

const DOTS = Array.from({ length: ROWS * COLUMNS }, (_, index) => ({ column: index % COLUMNS, row: Math.floor(index / COLUMNS) })).filter(({ column, row }) =>
  isDot(column, row, (row + 1) / (ROWS + 0.5)),
);

/** The next section's colour, coming up in dots over the end of this one. */
export function PixelEdge({ colour }: { colour: string }) {
  const id = useId();
  return (
    <svg className={styles.edge} width="100%" height={ROWS * CELL} aria-hidden focusable="false">
      <pattern id={id} width={COLUMNS * CELL} height={ROWS * CELL} patternUnits="userSpaceOnUse">
        {DOTS.map(({ column, row }) => (
          <rect key={`${column} ${row}`} x={column * CELL} y={row * CELL} width={CELL} height={CELL} fill={colour} shapeRendering="crispEdges" />
        ))}
      </pattern>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
