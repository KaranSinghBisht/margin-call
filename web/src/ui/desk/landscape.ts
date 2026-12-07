/** The account as a pixel landscape. Every position is a hill, and the valley floor is liquidation. */

const CELL = 7;
const DOT = 5;
/** How fast hills move towards where they should be, per second. */
const SPEED = 7;
const SETTLED = 0.0015;
/** An ordered pattern, so that edges dissolve into dots instead of fading. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((step) => (step + 0.5) / 16);

type Colour = readonly [number, number, number];
const VIOLET: Colour = [153, 69, 255];
const BLUE: Colour = [38, 160, 240];
const GREEN: Colour = [20, 226, 142];
const AMBER: Colour = [255, 200, 98];
const RED: Colour = [236, 62, 74];
const GROUND: Colour = [64, 74, 140];

export type Mood = "calm" | "call" | "danger";

export interface Hill {
  id: string;
  /** Where its peak is: 0 is the left edge, 1 the right. */
  at: number;
  /** 0 on the floor, 1 at the top. */
  height: number;
  mood: Mood;
}

const mix = (from: Colour, to: Colour, share: number): Colour => [0, 1, 2].map((part) => from[part] + (to[part] - from[part]) * share) as unknown as Colour;
const spectrum = (height: number): Colour => (height < 0.45 ? mix(VIOLET, BLUE, height / 0.45) : mix(BLUE, GREEN, Math.min(1, (height - 0.45) / 0.4)));

/** The same small bumps every time, so the land doesn't crawl while it moves. */
function rough(column: number): number {
  const wave = Math.sin(column * 0.37) * 0.5 + Math.sin(column * 0.83 + 1.7) * 0.3 + Math.sin(column * 1.91 + 0.4) * 0.2;
  return wave * 0.035;
}

export class Landscape {
  private hills: Hill[] = [];
  private readonly shown = new Map<string, { height: number; alarm: number }>();
  private frame = 0;
  private last = 0;
  private readonly resizing: ResizeObserver;

  /** `onMove` gets the height of each hill while it moves, for the labels that ride on the peaks. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly still: boolean,
    private readonly onMove: (id: string, height: number) => void,
  ) {
    this.resizing = new ResizeObserver(() => this.paint());
    this.resizing.observe(canvas);
  }

  show(hills: Hill[]): void {
    this.hills = hills;
    for (const { id } of hills) if (!this.shown.has(id)) this.shown.set(id, { height: 0, alarm: 0 });
    for (const id of [...this.shown.keys()]) if (!hills.some((hill) => hill.id === id)) this.shown.delete(id);
    cancelAnimationFrame(this.frame);
    this.last = performance.now();
    this.step(this.last);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.resizing.disconnect();
  }

  private readonly step = (time: number): void => {
    const share = this.still ? 1 : 1 - Math.exp((-SPEED * Math.min(100, time - this.last + 16)) / 1000);
    this.last = time;
    let moving = false;
    for (const { id, height, mood } of this.hills) {
      const now = this.shown.get(id)!;
      const alarm = mood === "calm" ? 0 : 1;
      now.height += (height - now.height) * share;
      now.alarm += (alarm - now.alarm) * share;
      moving ||= Math.abs(height - now.height) > SETTLED || Math.abs(alarm - now.alarm) > 0.01;
      this.onMove(id, now.height);
    }
    this.paint();
    if (moving) this.frame = requestAnimationFrame(this.step);
  };

  /** The highest hill at this place, and whose it is. */
  private ridge(x: number, width: number): { height: number; hill: Hill | null } {
    let best = { height: 0, hill: null as Hill | null };
    for (const hill of this.hills) {
      const height = this.shown.get(hill.id)!.height * Math.exp(-(((x - hill.at) / width) ** 2));
      if (height > best.height) best = { height, hill };
    }
    return best;
  }

  private paint(): void {
    const { canvas } = this;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const [width, height] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    const pen = canvas.getContext("2d");
    if (!pen) return;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    const columns = Math.ceil(width / CELL);
    const rows = Math.floor(height / CELL);
    const spread = Math.min(0.2, Math.max(0.1, 0.34 / Math.max(1, this.hills.length)));
    for (let column = 0; column < columns; column++) {
      const { height: ridge, hill } = this.ridge((column + 0.5) / columns, spread);
      this.paintColumn(pen, column, rows, Math.max(0.018, ridge + rough(column) * Math.min(1, ridge * 5)), hill, height);
    }
  }

  private paintColumn(pen: CanvasRenderingContext2D, column: number, rows: number, ridge: number, hill: Hill | null, bottom: number): void {
    const alarm = hill ? this.shown.get(hill.id)!.alarm : 0;
    const warning = hill?.mood === "danger" ? RED : AMBER;
    const top = Math.min(rows, Math.ceil(ridge * rows) + 1);
    for (let row = 0; row < top; row++) {
      const at = (row + 0.5) / rows;
      // Dense at the top of the hill and loose towards the floor, so the outline carries it.
      const density = at > ridge ? 0.25 : 0.34 + 0.66 * (at / Math.max(ridge, 0.02)) ** 1.5;
      if (density < BAYER[(column % 4) + 4 * (row % 4)]) continue;
      const calm = hill ? spectrum(at) : GROUND;
      const [red, green, blue] = mix(calm, warning, alarm);
      pen.fillStyle = `rgb(${red | 0} ${green | 0} ${blue | 0})`;
      pen.fillRect(column * CELL, bottom - (row + 1) * CELL, DOT, DOT);
    }
  }
}
