import { FLOATS_PER_BOX, type BoxList } from "../world/boxes";
import { makeProgram, NoWebGL, type Program } from "./program";
import { BOX_FRAGMENT, BOX_VERTEX, MAX_LIGHTS, SCREEN_FRAGMENT, SCREEN_VERTEX } from "./shaders";
import { RIGHT, TOWARD, UP, type Vec3 } from "./view";

export interface Light {
  at: Vec3;
  reach: number;
  color: Vec3;
}

export interface Picture {
  boxes: BoxList;
  lights: readonly Light[];
  target: Vec3;
  /** How many world units fit in half the height of the screen. */
  span: number;
  /** Moves the target off the middle of the screen, from -1 to 1. */
  shift: readonly [number, number];
  ambient: Vec3;
  moon: Vec3;
  /** How far from the target the world dissolves into dots. */
  reach: number;
  seconds: number;
  glow: number;
  alarm: number;
  /** Daylight: a bright sky, and clouds instead of coloured dots. */
  day?: boolean;
}

/** What's behind everything, and the darkest a box can get. */
const SKIES: Record<"night" | "day", { behind: Vec3; darkest: Vec3 }> = {
  night: { behind: [0.02, 0.039, 0.133], darkest: [0.018, 0.035, 0.12] },
  day: { behind: [0.49, 0.75, 0.95], darkest: [0.08, 0.125, 0.31] },
};

/** Position and normal of every corner of a cube. Only the three sides the camera can see. */
function visibleCube(): Float32Array {
  const faces: [Vec3, Vec3, Vec3][] = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  ];
  const corners: readonly [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  const data = faces.flatMap(([n, a, b]) =>
    corners.flatMap(([s, t]) => [0, 1, 2].map((i) => (n[i] + a[i] * s + b[i] * t) / 2).concat(n)),
  );
  return new Float32Array(data);
}

/** Draws boxes at a low resolution and shows them as dots. */
export class Renderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly boxProgram: Program;
  private readonly screenProgram: Program;
  private readonly boxArray: WebGLVertexArrayObject;
  private readonly screenArray: WebGLVertexArrayObject;
  private readonly instances: WebGLBuffer;
  private readonly frame: WebGLFramebuffer;
  private readonly texture: WebGLTexture;
  private readonly depth: WebGLRenderbuffer;
  private cells: [number, number] = [1, 1];
  private dot = 3;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) throw new NoWebGL("no WebGL 2");
    this.gl = gl;
    this.boxProgram = makeProgram(gl, BOX_VERTEX, BOX_FRAGMENT);
    this.screenProgram = makeProgram(gl, SCREEN_VERTEX, SCREEN_FRAGMENT);
    this.boxArray = gl.createVertexArray();
    this.screenArray = gl.createVertexArray();
    this.instances = gl.createBuffer();
    this.frame = gl.createFramebuffer();
    this.texture = gl.createTexture();
    this.depth = gl.createRenderbuffer();
    this.describeBoxes();
  }

  private describeBoxes(): void {
    const { gl } = this;
    gl.bindVertexArray(this.boxArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, visibleCube(), gl.STATIC_DRAW);
    for (const [place, offset] of [[0, 0], [1, 12]]) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, 3, gl.FLOAT, false, 24, offset);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    for (const [place, length, offset] of [[2, 3, 0], [3, 3, 12], [4, 4, 24]]) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, length, gl.FLOAT, false, FLOATS_PER_BOX * 4, offset);
      gl.vertexAttribDivisor(place, 1);
    }
  }

  /** `dotSize` is the size of one dot in CSS pixels. */
  resize(width: number, height: number, ratio: number, dotSize: number): void {
    const { gl, canvas } = this;
    this.dot = Math.max(1, Math.round(dotSize * ratio));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    this.cells = [Math.ceil(canvas.width / this.dot), Math.ceil(canvas.height / this.dot)];
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ...this.cells, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, ...this.cells);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
  }

  draw(picture: Picture): void {
    this.drawBoxes(picture);
    this.drawDots(picture);
  }

  private drawBoxes({ boxes, lights, target, span, shift, ambient, moon, reach }: Picture): void {
    const { gl, boxProgram: program, cells } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.viewport(0, 0, ...cells);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    program.use();
    gl.uniform3fv(program.at("target"), target);
    gl.uniform3fv(program.at("right"), RIGHT);
    gl.uniform3fv(program.at("up"), UP);
    gl.uniform3fv(program.at("toward"), TOWARD);
    gl.uniform2f(program.at("scale"), cells[1] / cells[0] / span, 1 / span);
    gl.uniform2fv(program.at("shift"), shift);
    gl.uniform3fv(program.at("ambient"), ambient);
    gl.uniform3fv(program.at("moon"), moon);
    gl.uniform1f(program.at("reach"), reach);
    const shown = lights.slice(0, MAX_LIGHTS);
    gl.uniform1i(program.at("lightCount"), shown.length);
    if (shown.length) {
      gl.uniform4fv(program.at("lights"), shown.flatMap((light) => [...light.at, light.reach]));
      gl.uniform3fv(program.at("lightColors"), shown.flatMap((light) => [...light.color]));
    }
    gl.bindVertexArray(this.boxArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, boxes.used(), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, boxes.count);
  }

  private drawDots({ seconds, glow, alarm, day = false }: Picture): void {
    const { gl, screenProgram: program, canvas } = this;
    const sky = SKIES[day ? "day" : "night"];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    program.use();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform2fv(program.at("cells"), this.cells);
    gl.uniform1f(program.at("dot_"), this.dot);
    gl.uniform1f(program.at("time"), seconds);
    gl.uniform1f(program.at("glow"), glow);
    gl.uniform1f(program.at("alarm"), alarm);
    gl.uniform3fv(program.at("ground"), sky.behind);
    gl.uniform3fv(program.at("darkest"), sky.darkest);
    gl.uniform1f(program.at("day"), day ? 1 : 0);
    gl.bindVertexArray(this.screenArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
