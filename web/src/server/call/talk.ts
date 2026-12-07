/** What is said on someone's call, for their own dashboard to show while it happens. Gone a quarter of an hour later. */

import { reportError } from "../log";
import type { Services } from "../services";
import type { Store } from "../storage/store";

export interface Spoken {
  from: "it" | "you";
  /** What was said, or the key that was pressed. */
  text: string;
}

export interface Talk {
  callId: string;
  /** When something was last said. */
  at: number;
  lines: Spoken[];
}

const KEEP = { ttlSeconds: 15 * 60 };
const MOST_LINES = 12;
/** The last words stay up for a moment after the call. */
const LINGER_MS = 20_000;

export const talkKey = (user: string) => `talk:${user}`;
export const readTalk = (store: Store, user: string) => store.get<Talk>(talkKey(user));

/** What the dashboard shows of it: nothing once the call has been over for a while. */
export const recentLines = (talk: Talk | null, onThePhone: boolean, now: number): Spoken[] | null => (talk && (onThePhone || now - talk.at < LINGER_MS) ? talk.lines : null);

/** Keeps one call's lines. The call never waits for this, and goes on if it fails. */
export class TalkNotes {
  private lines: Spoken[] = [];

  constructor(
    private readonly services: Pick<Services, "store" | "now">,
    private readonly user: string,
    private readonly callId: string,
  ) {}

  /** Goes on with the notes of a call whose connection dropped. */
  async resume(): Promise<void> {
    const before = await readTalk(this.services.store, this.user);
    if (before?.callId === this.callId) this.lines = [...before.lines, ...this.lines];
  }

  add(from: Spoken["from"], text: string): void {
    const { store, now } = this.services;
    if (!text.trim()) return;
    this.lines = [...this.lines, { from, text: text.trim() }].slice(-MOST_LINES);
    store.set(talkKey(this.user), { callId: this.callId, at: now(), lines: this.lines } satisfies Talk, KEEP).catch((error: unknown) => reportError("noting what was said", error));
  }
}
