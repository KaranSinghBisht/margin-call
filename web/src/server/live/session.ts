/** One call on the live voice. Twilio turns speech into text and back; what is said and done comes from the same code as any call. */

import { isNoise, keyAgrees, menu, outOfTime, soundsLikeYes } from "@/core";
import { decide, type Said } from "../call/decide";
import { resultOf } from "../call/result";
import { see } from "../call/scene";
import type { Step } from "../call/step";
import { TalkNotes } from "../call/talk";
import type { Waiting } from "../call/tickets";
import { WENT_WRONG } from "../call/words";
import { KnownError, reportError } from "../log";
import { forTheEar } from "../phone/voice";
import type { Services } from "../services";
import { Keeper } from "./keeper";
import type { FromTwilio, ToTwilio } from "./messages";
import { claimCall, savedCall, saveCall, type SavedCall } from "./saved";
import { inWords } from "./spell";

export interface Wire {
  send: (message: ToTwilio) => void;
  /** Ends the call, unless it has ended already. */
  close: () => void;
}

const TURN_MS = 6_000;
const RESULT_MS = 4_300;
const LOAD_MS = 3_000;
const KEEP_FRESH_MS = 2_000;
/** Quiet for this long after we stop talking counts as no answer, or this long while someone is being fetched to the phone. */
const SILENCE_MS = 6_000;
const FETCHING_MS = 45_000;
/** A yes this soon after a question can't be an answer to it. */
const TOO_SOON_MS = 1_500;
/** Words are reported about this long after they were said. */
const HEARING_MS = 1_500;
/** If a stray sound cut us off, this is how long someone gets to say or press something before we read out the keys again. */
const CUT_OFF_MS = 1_200;
/** After this, the next answer is the last. */
const LONGEST_MS = 8 * 60_000;
const LET_ME_SEE = "Let me see. ";

/** Roughly how long it takes to say something. Rather too long, because nobody tells us when the voice stops. */
export const speakingMs = (words: string) => 900 + words.split(/[\s-]+/).length * 400;

/** Said quickly, a word takes this long. */
const QUICK_WORD_MS = 300;
const wordsBeforeKey = (words: string) => words.slice(0, Math.max(0, words.lastIndexOf("Press "))).split(/[\s-]+/).filter(Boolean).length;

export class LiveCall {
  private id = "";
  private saved: SavedCall | null = null;
  private keeper: Keeper | null = null;
  private notes: TalkNotes | null = null;
  private refreshing?: NodeJS.Timeout;
  private quiet?: NodeJS.Timeout;
  private ending?: NodeJS.Timeout;
  /** Working on an answer, or saying goodbye. Anything said meanwhile isn't an answer to what comes next. */
  private busy = false;
  private askedAt = 0;
  private talkingUntil = 0;
  /** When "press one" can have been heard. A 1 before that was for the menu. */
  private confirmAt = 0;
  /** Twilio stopped our voice because it heard something. */
  private cutOff = false;

  constructor(
    private readonly services: Services,
    private readonly wire: Wire,
  ) {}

  async receive(message: FromTwilio): Promise<void> {
    switch (message.type) {
      case "setup":
        return this.start(message.customParameters?.call ?? "", message.connectionType === "reconnect");
      case "prompt":
        if (message.last && this.isStray(message.voicePrompt)) return this.carryOn();
        if (message.last) return this.answer({ heard: message.voicePrompt, digits: null });
        // Still talking. Have the account ready by the time they finish.
        clearTimeout(this.quiet);
        this.keeper?.warm();
        return this.waitForAnswer(SILENCE_MS * 2);
      case "dtmf":
        return this.answer({ heard: null, digits: message.digit });
      case "interrupt":
        this.cutOff = true;
        return this.waitForAnswer(SILENCE_MS);
      case "error":
        // The description can quote what was said, so only its code is logged.
        return reportError("the live voice", new KnownError(`Twilio's code ${/\b\d{5}\b/.exec(message.description)?.[0] ?? "is missing"}`));
    }
  }

  /** The connection is gone. */
  stop(): void {
    clearInterval(this.refreshing);
    clearTimeout(this.quiet);
    clearTimeout(this.ending);
    this.saved = null;
  }

  private async start(id: string, again: boolean): Promise<void> {
    const { store, now } = this.services;
    const saved = id && !this.saved ? await savedCall(store, id) : null;
    if (!saved || (!again && !(await claimCall(store, id)))) return this.wire.close();
    this.id = id;
    this.saved = { ...saved, startedAt: saved.startedAt ?? now() };
    const keeper = new Keeper(() => see(this.services, this.saved?.call ?? saved.call, now() + LOAD_MS), now);
    this.keeper = keeper;
    keeper.warm();
    this.refreshing = setInterval(() => keeper.warm(), KEEP_FRESH_MS);
    this.askedAt = now();
    this.talkingUntil = now() + (again ? 0 : speakingMs(saved.said));
    await saveCall(store, id, this.saved);
    this.notes = new TalkNotes(this.services, saved.call.user, saved.call.callId);
    if (again) await this.notes.resume().catch((error: unknown) => reportError("reading what was said", error));
    else this.notes.add("it", saved.said);
    if (saved.waiting) return this.work(() => this.tellResult(saved.waiting!));
    this.waitForAnswer((again ? 0 : speakingMs(saved.said)) + this.patience());
  }

  private patience = () => ((this.saved?.call.state.misses ?? 0) < 0 ? FETCHING_MS : SILENCE_MS);

  private waitForAnswer(ms: number): void {
    clearTimeout(this.quiet);
    if (this.busy || !this.saved) return;
    this.quiet = setTimeout(() => void this.answer({ heard: null, digits: null }), ms);
  }

  /** A sound during a warning that isn't worth an apology. The keys we were reading out matter more. */
  private isStray(heard: string): boolean {
    const state = this.saved?.call.state;
    return state?.mode === "ring" && !state.pending && this.services.now() < this.talkingUntil + HEARING_MS && isNoise(heard);
  }

  private carryOn(): void {
    if (!this.cutOff) return this.waitForAnswer(Math.max(0, this.talkingUntil - this.services.now()) + this.patience());
    clearTimeout(this.quiet);
    if (!this.busy) this.quiet = setTimeout(() => void this.work(() => this.readKeys()), CUT_OFF_MS);
  }

  /** Reads out a ring's keys again. Whatever was waiting for a yes is dropped. */
  private async readKeys(): Promise<void> {
    const scene = await this.keeper?.take().catch(() => null);
    if (!this.saved) return;
    const { call } = this.saved;
    const state = { ...call.state, pending: null };
    const said = menu(state, scene?.facts).trim();
    await this.remember({ call: { ...call, state }, said });
    this.say(said, false);
  }

  private answer(said: Said): Promise<void> {
    const { saved, keeper } = this;
    if (!saved || !keeper || this.busy) return Promise.resolve();
    this.notes?.add("you", said.digits ?? said.heard ?? "");
    const { now } = this.services;
    // Real money has its own key, which can't be meant for anything else.
    const real = saved.call.account === "phoenix" && !saved.call.practice;
    // They can't have heard what they'd be agreeing to, so read it back again.
    const heardBy = said.digits ? this.confirmAt : this.askedAt + TOO_SOON_MS;
    const tooSoon = !real && saved.call.state.pending && now() < heardBy && soundsLikeYes(said);
    if (tooSoon && said.digits && saved.call.state.mode === "ring") {
      // The key was for the menu before. An echo of that menu may have asked this question, so only go on if both mean the same.
      if (!keyAgrees(saved.call.state, said.digits)) return this.work(() => this.readKeys());
      return this.decideOn(saved, keeper, said);
    }
    return this.decideOn(saved, keeper, tooSoon ? { heard: "say that again", digits: null } : said);
  }

  private decideOn(saved: SavedCall, keeper: Keeper, heard: Said): Promise<void> {
    const { now } = this.services;
    return this.work(async () => {
      const thinking = () => this.wire.send({ type: "text", token: LET_ME_SEE, last: false });
      const step = await decide(this.services, saved.call, heard, { deadline: now() + TURN_MS, load: () => keeper.take(), previous: saved.said, thinking });
      await this.take(step);
    });
  }

  /** One thing at a time, and if it breaks, say so and hang up. */
  private async work(run: () => Promise<void>): Promise<void> {
    clearTimeout(this.quiet);
    this.busy = true;
    try {
      await run();
    } catch (error) {
      reportError("a live call", error);
      this.say(WENT_WRONG, true);
    }
    if (this.ending) return;
    this.busy = false;
    this.keeper?.clear();
    this.keeper?.warm();
  }

  private async take(step: Step): Promise<void> {
    if (!this.saved) return;
    if (step.kind === "wait") {
      await this.remember({ waiting: step.waiting });
      this.say(step.say, false);
      return this.tellResult(step.waiting);
    }
    if (step.kind !== "talk") return this.say(step.say, true);
    const { saved } = this;
    const late = this.services.now() - (saved.startedAt ?? 0) > LONGEST_MS;
    const { say, state, end } = late ? outOfTime(step.output) : step.output;
    await this.remember({ call: { ...saved.call, state, counts: step.counts, practice: step.practice }, said: say, waiting: null });
    this.say(say, end);
  }

  private async tellResult(waiting: Waiting): Promise<void> {
    const { now } = this.services;
    for (let hop = 1; this.saved; hop++) {
      const step = await resultOf(this.services, { ...this.saved.call, ...waiting, hop }, now() + RESULT_MS);
      if (step.kind !== "again") return this.take(step);
      this.say(step.say, false);
    }
  }

  private async remember(change: Partial<SavedCall>): Promise<void> {
    if (!this.saved) return;
    this.saved = { ...this.saved, ...change };
    await saveCall(this.services.store, this.id, this.saved);
  }

  private say(words: string, end: boolean): void {
    if (!this.saved) return;
    const token = inWords(forTheEar(words));
    this.notes?.add("it", words);
    this.wire.send({ type: "text", token, last: true });
    this.askedAt = this.services.now();
    const ms = speakingMs(token);
    this.talkingUntil = this.askedAt + ms;
    this.confirmAt = this.askedAt + Math.max(TOO_SOON_MS, wordsBeforeKey(token) * QUICK_WORD_MS);
    this.cutOff = false;
    clearTimeout(this.quiet);
    if (end) this.ending = setTimeout(() => this.wire.send({ type: "end" }), ms);
    // `busy` is still set here, so this can't go through `waitForAnswer`.
    else this.quiet = setTimeout(() => void this.answer({ heard: null, digits: null }), ms + this.patience());
  }
}
