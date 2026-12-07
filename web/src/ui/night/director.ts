import type { AccountFacts, Action } from "@/core";
import { Conversation } from "../call/conversation";
import type { PhoneAudio } from "../call/phone-audio";
import { askAboutPractice } from "../call/think";
import { easeInOut, easeOut, linear, tween, wait } from "./motion";
import { NIGHT_END, NIGHT_START } from "./night-data";
import { paceAt } from "./pace";
import { ACCOUNT, CALL_AT, type Choice, cutOf, factsAt, LIQUIDATED, notRecorded, pointAfter, pointAt, type ReplayEvent } from "./replay";
import type { NightStage } from "./stage";

export type Phase = "idle" | "falling" | "ringing" | "talking" | "running" | "morning";

export interface Screen {
  phase: Phase;
  call: Conversation | null;
  choice: Choice | null;
  /** True once the phone was picked up, whatever was decided. */
  answered: boolean;
  /** True once the position has been cut, by you or by the guard. */
  cut: boolean;
  /** SOL in the position now. */
  size: number;
  /** True once the old liquidation price has been crossed. */
  wouldBeGone: boolean;
}

export const IDLE: Screen = { phase: "idle", call: null, choice: null, answered: false, cut: false, size: ACCOUNT.size, wouldBeGone: false };

function choiceOf(action: Action | null): Choice {
  if (!action) return "missed";
  if (action.kind !== "cut") return "hold";
  return action.bps === 10_000 ? "close" : "half";
}

const PULSE_MS = 1500;
/** A longer gap means the tab was in the background, and the night waits for you to come back. */
const LONGEST_FRAME_MS = 250;

/** Plays the night as a script: fall asleep, ring, listen, act, wake up. The visitor's choices decide which branch runs. */
export class NightDirector {
  private screen = IDLE;
  private readonly listeners = new Set<() => void>();
  private run: AbortController | null = null;
  private facts: AccountFacts = factsAt("none", CALL_AT.t, CALL_AT.mark);
  private decide: ((picked: boolean) => void) | null = null;
  private hurry = false;

  constructor(
    private readonly stage: NightStage,
    private readonly audio: PhoneAudio,
    private readonly still: () => boolean,
  ) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getScreen = (): Screen => this.screen;

  readonly start = (): void => {
    this.stop();
    this.audio.open();
    this.audio.claim(this.stop);
    this.run = new AbortController();
    void this.play(this.run.signal);
  };

  readonly answer = (): void => this.decide?.(true);
  readonly letItRing = (): void => this.decide?.(false);
  readonly skip = (): void => {
    this.hurry = true;
  };

  readonly stop = (): void => {
    this.run?.abort();
    this.screen.call?.hangUp();
    this.audio.stopRinging();
    this.decide = null;
    this.hurry = false;
    this.stage.update({ now: NIGHT_START, ground: null, oldGround: null, showPrice: false, pulse: 0 });
    this.show(IDLE);
  };

  private show(change: Partial<Screen>): void {
    this.screen = { ...this.screen, ...change };
    for (const listener of this.listeners) listener();
  }

  private async play(signal: AbortSignal): Promise<void> {
    this.show({ phase: "falling" });
    await this.openPosition(signal);
    await this.advance(CALL_AT.t, signal);
    const choice = await this.phoneRings(signal);
    if (signal.aborted) return;
    this.show({ phase: "running", choice, call: null });
    await this.liveThroughIt(choice, signal);
    if (!signal.aborted) this.show({ phase: "morning" });
  }

  /** The ground rises to the liquidation price as the position opens. */
  private async openPosition(signal: AbortSignal): Promise<void> {
    const ground = pointAt("none", NIGHT_START).liqPrice ?? 0;
    this.stage.update({ showPrice: true });
    await this.moveGround(ground - 6, ground, 1300, signal);
    await wait(this.still() ? 0 : 700, signal);
  }

  private async phoneRings(signal: AbortSignal): Promise<Choice> {
    if (signal.aborted) return "missed";
    this.show({ phase: "ringing" });
    this.audio.startRinging();
    const ringing = new AbortController();
    signal.addEventListener("abort", () => ringing.abort(), { once: true });
    void this.pulse(ringing.signal);
    const picked = await this.pickedUp(signal);
    ringing.abort();
    this.stage.update({ pulse: 0 });
    this.audio.stopRinging();
    return picked ? this.talk(signal) : "missed";
  }

  private async talk(signal: AbortSignal): Promise<Choice> {
    this.facts = factsAt("none", CALL_AT.t, CALL_AT.mark);
    const call = new Conversation(this.audio, {
      facts: () => this.facts,
      scope: "danger",
      actLinePct: ACCOUNT.actLineBps / 100,
      act: async (action) => ({ after: await this.act(action, signal) }),
      think: askAboutPractice,
      refuse: notRecorded,
    });
    this.show({ phase: "talking", answered: true, call });
    call.open("ring", "SOL");
    return choiceOf(await call.ended);
  }

  private async act(action: Action, signal: AbortSignal): Promise<AccountFacts> {
    const choice = choiceOf(action);
    const cut = action.kind === "cut" ? cutOf(choice) : null;
    if (cut) {
      await this.dropGround(choice, cut, signal);
      this.facts = factsAt(choice, cut.t, cut.mark, pointAfter(choice, cut));
    }
    return this.facts;
  }

  /** From the call to noon. If nobody acted, the backstop does it at the second line. */
  private async liveThroughIt(choice: Choice, signal: AbortSignal): Promise<void> {
    const cut = cutOf(choice);
    if (cut && cut.t > this.stage.frame.now) {
      await this.advance(cut.t, signal);
      await this.dropGround(choice, cut, signal);
      await wait(this.hurry || this.still() ? 0 : 2600, signal);
    }
    if (LIQUIDATED) {
      await this.advance(LIQUIDATED.t, signal);
      if (signal.aborted) return;
      this.show({ wouldBeGone: true });
      await wait(this.hurry || this.still() ? 0 : 1800, signal);
    }
    await this.advance(NIGHT_END, signal);
  }

  private async dropGround(choice: Choice, cut: ReplayEvent, signal: AbortSignal): Promise<void> {
    const from = this.stage.frame.ground ?? 0;
    const to = pointAfter(choice, cut).liqPrice;
    this.stage.update({ oldGround: { price: from, from: cut.t, strength: 1 } });
    this.show({ cut: true, size: cut.sizeAfter });
    await this.moveGround(from, to ?? from - 12, 1900, signal);
    if (to === null && !signal.aborted) this.stage.update({ ground: null });
  }

  private moveGround(from: number, to: number, ms: number, signal: AbortSignal): Promise<void> {
    const duration = this.hurry || this.still() ? 0 : ms;
    return tween(from, to, duration, easeInOut, signal, (ground) => this.stage.update({ ground }));
  }

  private advance(to: number, signal: AbortSignal): Promise<void> {
    if (this.still()) this.hurry = true;
    return new Promise((resolve) => {
      let last = performance.now();
      const step = (time: number) => {
        if (signal.aborted) return resolve();
        const passed = Math.min(LONGEST_FRAME_MS, Math.max(0, time - last)) * paceAt(this.stage.frame.now - NIGHT_START);
        last = time;
        const now = this.hurry ? to : Math.min(to, this.stage.frame.now + passed);
        this.stage.update({ now });
        if (now < to) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  private async pulse(signal: AbortSignal): Promise<void> {
    if (this.still()) return;
    while (!signal.aborted) {
      await tween(0, 1, PULSE_MS, easeOut, signal, (pulse) => this.stage.update({ pulse }));
      await tween(0, 1, 250, linear, signal, () => undefined);
    }
  }

  private pickedUp(signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      this.decide = (picked) => {
        this.decide = null;
        resolve(picked);
      };
      signal.addEventListener("abort", () => resolve(false), { once: true });
    });
  }
}
