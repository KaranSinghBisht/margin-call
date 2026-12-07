import styles from "./plans.module.css";

/** One big pixel. A window is one of them, with one of wall on every side. */
const PIXEL = 6;

interface Props {
  /** One lit window each. */
  minutes: number;
  across: number;
}

/** A house in the city of the first screen. The more there is to talk, the taller it is. */
export function Building({ minutes, across }: Props) {
  const floors = Math.ceil(minutes / across);
  const width = across * 2 + 1;
  const wall = floors * 2 + 2;
  const roof = across > 4 ? 4 : 2;
  const windows = Array.from({ length: minutes }, (_, index) => ({ x: (index % across) * 2 + 1, y: roof + Math.floor(index / across) * 2 + 1 }));
  // Not every lamp is the same.
  const draw = (dim: boolean) => windows.filter((_, index) => ((index * 7) % 11 < 3) === dim).map(({ x, y }) => `M${x} ${y}h1v1h-1z`).join("");
  return (
    <svg className={styles.building} viewBox={`0 0 ${width} ${roof + wall}`} width={width * PIXEL} height={(roof + wall) * PIXEL} shapeRendering="crispEdges" aria-hidden focusable="false">
      <path className={styles.wall} d={`M0 ${roof}h${width}v${wall}h-${width}z M2 ${roof - 1}h${width - 4}v1h-${width - 4}z M3 0h1v${roof}h-1z`} />
      <path className={styles.lit} d={draw(false)} />
      <path className={styles.dim} d={draw(true)} />
    </svg>
  );
}
