import { clockTime, percent, price } from "../format";
import { markAt } from "../night/night-data";
import { CALL_AT, pointAt } from "../night/replay";
import { paintRift, type RiftSize } from "../rift/paint-rift";
import { Renderer } from "./gl/renderer";
import { pictureAt } from "./scene";
import { morningScene } from "./scenes";
import { BEATS, type BeatName, clockAt, speaking, within } from "./timeline";

/** Screens of scrolling for the tear in, the flight and the tear out. The stylesheet has the sum. */
const TEAR_IN = 1.4;
const FLIGHT = 9.4;
const TEAR_OUT = 1.5;

const clamp = (t: number) => Math.max(0, Math.min(1, t));

export interface Moment {
  beat: BeatName | null;
  /** How many lines of the call have been said. */
  lines: number;
  /** Which layer the visitor is looking at. */
  layer: "before" | "flight" | "after";
}

export const START: Moment = { beat: null, lines: 0, layer: "before" };

const LINES_AT = [0.04, 0.28, 0.5, 0.74];

function momentAt(at: number, tearIn: number, tearOut: number, still: boolean): Moment {
  const layer = tearIn < 0.5 ? "before" : tearOut >= 0.5 ? "after" : "flight";
  // Words wait until the tear is out of their way. Without motion there is no tear.
  const clear = still || (tearIn > 0.8 && tearOut < 0.1);
  const beat = layer === "flight" && clear ? speaking(at) : null;
  return { beat, layer, lines: beat ? LINES_AT.filter((from) => within(beat, at) >= from).length : 0 };
}

interface Parts {
  root: HTMLElement;
  world: HTMLCanvasElement;
  rift: HTMLCanvasElement;
}

/** Follows the scroll position and draws the world and the tears for it. It only runs while the section is on screen. */
export class FlyoverStage {
  private renderer: Renderer | null = null;
  private size: RiftSize = { width: 1, height: 1, cell: 14 };
  private texts = new Map<string, HTMLElement>();
  private shown = -1;
  private moment = START;
  private frame = 0;
  private visible = false;

  constructor(
    private readonly parts: Parts,
    private readonly still: boolean,
    private readonly onMoment: (moment: Moment) => void,
  ) {
    for (const element of parts.root.querySelectorAll<HTMLElement>("[data-live]")) this.texts.set(element.dataset.live ?? "", element);
  }

  /** Throws if the browser can't draw it. */
  attach(): () => void {
    this.renderer = new Renderer(this.parts.world);
    const resizing = new ResizeObserver(() => this.resize());
    const watching = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible) this.next();
    });
    resizing.observe(this.parts.world);
    watching.observe(this.parts.root);
    return () => {
      resizing.disconnect();
      watching.disconnect();
      cancelAnimationFrame(this.frame);
    };
  }

  private resize(): void {
    const { world, rift } = this.parts;
    const [width, height] = [world.clientWidth, world.clientHeight];
    if (!width || !height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const narrow = width < 720;
    this.renderer?.resize(width, height, ratio, narrow ? 2 : 3);
    this.size = { width, height, cell: narrow ? 10 : 14 };
    rift.width = Math.round(width * ratio);
    rift.height = Math.round(height * ratio);
    rift.getContext("2d")?.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.draw(performance.now());
  }

  private next(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame((time) => {
      this.draw(time);
      if (this.visible) this.next();
    });
  }

  /** How many screens have been scrolled, following the finger closely but without its jolts. */
  private scrolled(): number {
    const screens = Math.max(0, -this.parts.root.getBoundingClientRect().top / this.size.height);
    const far = Math.abs(screens - this.shown) > 3;
    this.shown = this.still || far || this.shown < 0 ? screens : this.shown + (screens - this.shown) * 0.16;
    return this.shown;
  }

  private draw(time: number): void {
    const context = this.parts.rift.getContext("2d");
    if (!this.renderer || !context) return;
    const screens = this.scrolled();
    const seconds = this.still ? 0 : time / 1000;
    const tearIn = clamp(screens / TEAR_IN);
    const tearOut = clamp((screens - TEAR_IN - FLIGHT) / TEAR_OUT);
    const at = this.settle(clamp((screens - TEAR_IN) / FLIGHT));
    const moment = momentAt(at, tearIn, tearOut, this.still);
    const aspect = this.size.width / this.size.height;
    if (moment.layer === "flight") this.renderer.draw(pictureAt(at, seconds, aspect));
    if (moment.layer === "after") this.renderer.draw(morningScene({ seconds, aspect, still: this.still }));
    paintRift(context, this.size, this.still ? 1 : tearOut > 0 ? tearOut : tearIn, seconds);
    this.write(at);
    if (moment.beat === this.moment.beat && moment.lines === this.moment.lines && moment.layer === this.moment.layer) return;
    this.moment = moment;
    this.onMoment(moment);
  }

  /** Without motion, the camera cuts from place to place instead of flying. */
  private settle(at: number): number {
    if (!this.still) return at;
    const beat = [...BEATS].reverse().find(({ from }) => at >= from - 0.02) ?? BEATS[0];
    return Math.max(beat.from, Math.min(beat.to, at));
  }

  private write(at: number): void {
    const now = clockAt(at);
    const mark = markAt(now);
    const liquidation = pointAt("none", Math.min(now, CALL_AT.t)).liqPrice;
    const values = { clock: clockTime(now), price: price(mark), room: liquidation ? percent(((mark - liquidation) / mark) * 100) : "" };
    for (const [name, value] of Object.entries(values)) {
      const element = this.texts.get(name);
      if (element && element.textContent !== value) element.textContent = value;
    }
  }
}
