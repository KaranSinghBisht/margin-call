import type { BoxList } from "./boxes";

const POST = 2.2;
const PITCH = 2.9;

/** Red posts that shoot up around the stack when somebody tries something. `raised` runs from 0, in the ground, to 1. */
export function barrier(boxes: BoxList, raised: number): void {
  if (raised <= 0) return;
  const [left, right, back, front] = [-8, 18.1, -8, 12.3];
  const post = (x: number, z: number, order: number) => {
    const tall = 9 + ((order * 5) % 4) * 1.6;
    boxes.add(x, -6 - tall + (tall + 6) * raised, z, POST, tall, POST, order % 2 ? "#f0405c" : "#c8264a", 0.8);
  };
  for (let x = left, order = 0; x <= right + 0.1; x += PITCH, order++) for (const z of [back, front]) post(x, z, order);
  for (let z = back + PITCH, order = 1; z < front - 0.1; z += PITCH, order++) for (const x of [left, right]) post(x, z, order);
}
