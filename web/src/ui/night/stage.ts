import { NEW_YORK, sunPosition } from "../sky/astronomy";
import { quietAreaOf, type QuietArea } from "../sky/projection";
import { calendarDay, clockTime, percent, price } from "../format";
import { buildCity, type City } from "./city";
import { type Layout, makeLayout, priceToY, timeToX } from "./layout";
import { markAt, NIGHT_START } from "./night-data";
import { type NightFrame, paintFrame } from "./paint-frame";
import { LIQUIDATED } from "./replay";

const MAX_PIXEL_RATIO = 2;
/** Heights of the sun at which dark text reads better: first low in the sky, where dawn begins, then high up. */
const DAWN_SUN = -8;
const DAYLIGHT_SUN = 3;
/** Labels move to the left of the dot when there is no room on the right. */
const LABEL_ROOM = 120;
/** Below this gap the note about the old liquidation price no longer fits in the sky, so it goes into the ground. */
const NOTE_ROOM = 76;

type LiveText = "clock" | "day" | "price" | "room" | "ground";

/**
 * Draws the night and keeps the few words that move with it in step. It lives outside React so that sixty frames a
 * second don't mean sixty renders a second.
 */
export class NightStage {
  readonly frame: NightFrame = { now: NIGHT_START, ground: null, oldGround: null, showPrice: false, pulse: 0 };

  private canvas: HTMLCanvasElement | null = null;
  private root: HTMLElement | null = null;
  private layout: Layout | null = null;
  private city: City = { buildings: [], windows: [] };
  private words: Element | null = null;
  private quiet: QuietArea | null = null;
  private texts = new Map<LiveText, HTMLElement>();
  private observer: ResizeObserver | null = null;
  private queued = 0;
  private markerY = 0;

  attach(root: HTMLElement, canvas: HTMLCanvasElement): () => void {
    this.root = root;
    this.canvas = canvas;
    for (const element of root.querySelectorAll<HTMLElement>("[data-live]")) {
      this.texts.set(element.dataset.live as LiveText, element);
    }
    this.words = root.querySelector("[data-words]");
    this.observer = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.target === root)) this.resize();
      else this.makeRoom();
    });
    this.observer.observe(root);
    if (this.words) this.observer.observe(this.words);
    this.resize();
    return () => this.detach();
  }

  /** Asks for a repaint on the next screen refresh. */
  update(change: Partial<NightFrame>): void {
    Object.assign(this.frame, change);
    if (!this.queued) this.queued = requestAnimationFrame(() => this.paint());
  }

  private detach(): void {
    cancelAnimationFrame(this.queued);
    this.queued = 0;
    this.observer?.disconnect();
    this.texts.clear();
    this.root = null;
    this.canvas = null;
  }

  /** Keeps the stars away from the words, which change as the night goes on. */
  private makeRoom(): void {
    if (!this.root) return;
    this.quiet = quietAreaOf(this.words, this.root);
    this.update({});
  }

  private resize(): void {
    if (!this.root || !this.canvas) return;
    const { clientWidth, clientHeight } = this.root;
    const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(clientWidth * ratio);
    this.canvas.height = Math.round(clientHeight * ratio);
    this.canvas.getContext("2d")?.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.layout = makeLayout(clientWidth, clientHeight);
    this.city = buildCity(this.layout);
    this.quiet = quietAreaOf(this.words, this.root);
    if (LIQUIDATED) {
      this.markerY = priceToY(this.layout, LIQUIDATED.mark);
      this.root.style.setProperty("--marker-x", `${timeToX(this.layout, LIQUIDATED.t)}px`);
      this.root.style.setProperty("--marker-y", `${this.markerY}px`);
    }
    this.paint();
  }

  private paint(): void {
    this.queued = 0;
    const context = this.canvas?.getContext("2d");
    if (!context || !this.layout || !this.root) return;
    paintFrame(context, { layout: this.layout, city: this.city, quiet: this.quiet }, this.frame);
    this.placeWords(this.root, this.layout);
  }

  private placeWords(root: HTMLElement, layout: Layout): void {
    const { now, ground } = this.frame;
    const mark = markAt(now);
    root.style.setProperty("--head-x", `${timeToX(layout, now).toFixed(1)}px`);
    root.style.setProperty("--head-y", `${priceToY(layout, mark).toFixed(1)}px`);
    const groundY = ground === null ? layout.height : priceToY(layout, ground);
    root.style.setProperty("--ground-y", `${groundY.toFixed(1)}px`);
    root.dataset.note = groundY - this.markerY < NOTE_ROOM ? "ground" : "sky";
    const sun = sunPosition(now, NEW_YORK).altitude;
    root.dataset.dawn = String(sun > DAWN_SUN);
    root.dataset.daylight = String(sun > DAYLIGHT_SUN);
    root.dataset.side = timeToX(layout, now) > layout.width - LABEL_ROOM ? "left" : "right";
    this.write("clock", clockTime(now));
    this.write("day", calendarDay(now));
    this.write("price", price(mark));
    this.write("room", ground === null ? "" : percent(Math.max(0, ((mark - ground) / mark) * 100)));
    this.write("ground", ground === null ? "" : price(ground));
  }

  private write(name: LiveText, value: string): void {
    const element = this.texts.get(name);
    if (element && element.textContent !== value) element.textContent = value;
  }
}
