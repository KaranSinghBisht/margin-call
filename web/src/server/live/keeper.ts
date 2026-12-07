/** Keeps an account fresh while someone is on the line, so that an answer doesn't have to wait for Phoenix. */

import type { Scene } from "../call/scene";

type Loaded = { at: number; scene: Scene | null };

/** Loading again sooner than this isn't worth it. */
const FRESH_MS = 1_500;
/** Never answer from anything older. Every trade is checked again where it happens. */
const OLDEST_MS = 4_000;

export class Keeper {
  private ready: Loaded | null = null;
  private loading: { at: number; result: Promise<Loaded> } | null = null;

  constructor(
    private readonly load: () => Promise<Scene | null>,
    private readonly now: () => number,
  ) {}

  /** Starts loading if what we have is getting old. */
  warm(): void {
    const newest = this.loading ?? this.ready;
    if (!newest || this.now() - newest.at >= FRESH_MS) this.fetch().catch(() => undefined);
  }

  /** The account as it was a moment ago at most. */
  async take(): Promise<Scene | null> {
    if (this.ready && this.now() - this.ready.at <= OLDEST_MS) return this.ready.scene;
    const underway = this.loading && this.now() - this.loading.at <= OLDEST_MS ? this.loading.result : null;
    const loaded = (await underway?.catch(() => null)) ?? (await this.fetch());
    return loaded.scene;
  }

  /** Forgets everything, because something has just changed. */
  clear(): void {
    this.ready = null;
    this.loading = null;
  }

  private fetch(): Promise<Loaded> {
    const at = this.now();
    const result = this.load().then((scene) => ({ at, scene }));
    const loading = { at, result };
    this.loading = loading;
    const done = (loaded: Loaded | null) => {
      // Cleared or overtaken in the meantime: then this is about the past.
      if (this.loading !== loading) return;
      this.loading = null;
      if (loaded) this.ready = loaded;
    };
    result.then(done, () => done(null));
    return result;
  }
}
