import { BAYER } from "./bayer";

const LEVELS = 7;
/** No dot is darker than the page itself. */
const DARKEST = [5, 10, 34];

/** How many CSS pixels one dot takes up. */
export const dotSize = (width: number) => (width < 720 ? 2 : 3);

/** Makes the canvas as small as its picture will be, with one pixel for each dot. The stylesheet scales it up without smoothing. */
export function sizeForDots(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
  const dot = dotSize(width);
  canvas.width = Math.ceil(width / dot);
  canvas.height = Math.ceil(height / dot);
  canvas.style.width = `${canvas.width * dot}px`;
  canvas.style.height = `${canvas.height * dot}px`;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context?.setTransform(1 / dot, 0, 0, 1 / dot, 0, 0);
  return context;
}

/** Leaves only a few shades of every colour and mixes the rest from dots, like the world in the flyover. */
export function toDots(context: CanvasRenderingContext2D): void {
  const { width, height } = context.canvas;
  if (!width || !height) return;
  const picture = context.getImageData(0, 0, width, height);
  const { data } = picture;
  for (let row = 0, at = 0; row < height; row++) {
    for (let column = 0; column < width; column++, at += 4) {
      const threshold = BAYER[(column & 3) + 4 * (row & 3)];
      for (let channel = 0; channel < 3; channel++) {
        const stepped = (Math.floor((data[at + channel] / 255) * LEVELS + threshold) / LEVELS) * 255;
        data[at + channel] = Math.max(DARKEST[channel], stepped);
      }
    }
  }
  context.putImageData(picture, 0, 0);
}
