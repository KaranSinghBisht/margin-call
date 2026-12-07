import { type Picture, Renderer } from "./renderer";

export interface Clock {
  seconds: number;
  /** Width over height. */
  aspect: number;
  /** The visitor asked for less motion: show how things end up, not how they get there. */
  still: boolean;
}

export type Scene = (clock: Clock) => Picture;

export interface RunningWorld {
  show(scene: Scene): void;
  stop(): void;
}

const FRAME_MS = 1000 / 30;
/** The moment a still picture shows. */
const STILL_SECONDS = 1.5;

/**
 * Draws a scene of boxes into a canvas of any size, for as long as it can be seen. `covered` says when something lies on top of it.
 * Throws if the browser can't draw it.
 */
export function runWorld(canvas: HTMLCanvasElement, first: Scene, still: boolean, covered: () => boolean): RunningWorld {
  const renderer = new Renderer(canvas);
  let scene = first;
  let frame = 0;
  let last = 0;
  const draw = (time: number) => {
    const [width, height] = [canvas.clientWidth, canvas.clientHeight];
    if (width && height) renderer.draw(scene({ seconds: still ? STILL_SECONDS : time / 1000, aspect: width / height, still }));
  };
  const loop = (time: number) => {
    frame = requestAnimationFrame(loop);
    if (time - last < FRAME_MS - 2 || covered()) return;
    last = time;
    draw(time);
  };
  const resizing = new ResizeObserver(() => {
    const [width, height] = [canvas.clientWidth, canvas.clientHeight];
    if (!width || !height) return;
    renderer.resize(width, height, Math.min(2, window.devicePixelRatio || 1), window.innerWidth < 720 ? 2 : 3);
    draw(performance.now());
  });
  const watching = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry.isIntersecting && !still) frame = requestAnimationFrame(loop);
  });
  resizing.observe(canvas);
  watching.observe(canvas);
  return {
    show(next) {
      scene = next;
      if (still) draw(0);
    },
    stop() {
      resizing.disconnect();
      watching.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
