import { makeProgram, NoWebGL } from "../flyover/gl/program";
import { GRADIENT_FRAGMENT, SCREEN_VERTEX } from "../flyover/gl/shaders";

const FRAMES_PER_SECOND = 24;

/** A band of drifting dots, violet to green. It only moves while it's on screen. Throws if the browser can't draw it. */
export function runGradient(canvas: HTMLCanvasElement, still: boolean): () => void {
  const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!gl) throw new NoWebGL("no WebGL 2");
  const program = makeProgram(gl, SCREEN_VERTEX, GRADIENT_FRAGMENT);
  const empty = gl.createVertexArray();
  let frame = 0;
  let last = 0;
  const draw = (time: number) => {
    const dot = Math.max(2, Math.round(3 * (canvas.width / Math.max(1, canvas.clientWidth))));
    gl.viewport(0, 0, canvas.width, canvas.height);
    program.use();
    gl.uniform2f(program.at("cells"), canvas.width / dot, canvas.height / dot);
    gl.uniform1f(program.at("dot_"), dot);
    gl.uniform1f(program.at("time"), still ? 12 : time / 1000);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (time: number) => {
    if (time - last > 1000 / FRAMES_PER_SECOND) {
      last = time;
      draw(time);
    }
    if (!still) frame = requestAnimationFrame(loop);
  };
  const resizing = new ResizeObserver(() => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    draw(performance.now());
  });
  const watching = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry.isIntersecting) frame = requestAnimationFrame(loop);
  });
  resizing.observe(canvas);
  watching.observe(canvas);
  return () => {
    resizing.disconnect();
    watching.disconnect();
    cancelAnimationFrame(frame);
  };
}
