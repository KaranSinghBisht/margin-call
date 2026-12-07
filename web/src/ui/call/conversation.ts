import { type AccountFacts, type Action, type ActionProblem, afterAction, type AlertRule, type CallState, menu, openAlert, openCall, type Scope, takeReworded, takeTurn, type TurnInput, type TurnOutput } from "@/core";
import { ANYTHING_ELSE } from "@/core/speak/sentences";
import type { PhoneAudio } from "./phone-audio";
import { toSentences } from "./sentences";
import type { Thought } from "./think";

/** The account after an action, or null if that isn't known. `problem` says why nothing happened. */
export interface Acted {
  after: AccountFacts | null;
  problem?: ActionProblem;
}

/** What the call is about, and what it's allowed to do. */
export interface CallHost {
  facts: () => AccountFacts;
  scope: Scope;
  /** Where the guard cuts by itself, in percent. */
  actLinePct?: number;
  act: (action: Action) => Promise<Acted>;
  /** Helps with what the rules don't understand. Null means it couldn't. */
  think: (question: string, facts: AccountFacts, previous?: string) => Promise<Thought | null>;
  /** Something this call can't do that a real one could. Returns what to say instead. */
  refuse?: (action: Action) => string | null;
  /** This call can only look. It says this instead of doing anything, or asking whether it should. */
  onlyLooks?: string;
}

export interface CallView {
  status: "speaking" | "listening" | "working" | "ended";
  /** The sentence being said, or the last one said. */
  caption: string;
  heard: string | null;
  /** `ring`: keys 1, 2 and 3 act at once. `ask`: an ordinary conversation. */
  mode: CallState["mode"];
  /** A spoken trade that was read back and needs a yes, in full. */
  confirming: string | null;
  /** The trade carried out on this call, if any. */
  done: Action | null;
}

const BEFORE: CallView = { status: "working", caption: "", heard: null, mode: "ask", confirming: null, done: null };

/** One phone call in the browser. The words and rules come from `core`, the same code that answers the real phone. */
export class Conversation {
  private view = BEFORE;
  private state: CallState | null = null;
  private speech = new AbortController();
  private busy = false;
  private said = "";
  private readonly listeners = new Set<() => void>();
  private readonly end = Promise.withResolvers<Action | null>();

  constructor(
    private readonly audio: PhoneAudio,
    private readonly host: CallHost,
  ) {}

  /** Settles when either side hangs up, with whatever was done on the call. */
  get ended(): Promise<Action | null> {
    return this.end.promise;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getView = (): CallView => this.view;

  open(mode: CallState["mode"], focus?: string): void {
    void this.deliver(openCall(this.host.facts(), mode, focus, this.host.scope));
  }

  /** A call that an alert asked for. */
  openAbout(rule: AlertRule): void {
    void this.deliver(openAlert(this.host.facts(), rule, this.host.scope !== "none"));
  }

  readonly press = (key: string): void => {
    if (this.busy || this.view.status === "ended") return;
    this.audio.press(key);
    void this.take(null, key);
  };

  readonly hear = (words: string): void => {
    const heard = words.trim().slice(0, 200);
    if (heard && !this.busy) void this.take(heard, null);
  };

  readonly hangUp = (): void => {
    if (this.view.status === "ended") return;
    this.speech.abort();
    this.show({ status: "ended" });
    this.end.resolve(this.view.done);
  };

  private show(change: Partial<CallView>): void {
    this.view = { ...this.view, ...change };
    for (const listener of this.listeners) listener();
  }

  private async take(heard: string | null, digits: string | null): Promise<void> {
    if (!this.state || this.view.status === "ended") return;
    this.speech.abort();
    const facts = this.host.facts();
    const input = { facts, state: this.state, heard, digits, scope: this.host.scope, actLinePct: this.host.actLinePct, previous: this.said.slice(0, 600) };
    this.show({ heard });
    const turn = await this.think(input, takeTurn(input));
    // They may have hung up while we were thinking.
    if (this.getView().status === "ended") return;
    if (this.host.onlyLooks && (turn.action || turn.state.pending)) return this.deliver({ ...turn, say: this.host.onlyLooks, state: { ...turn.state, pending: null }, action: null });
    const refusal = turn.action && this.host.refuse?.(turn.action);
    if (refusal) return this.deliver({ ...turn, say: refusal, action: null });
    if (turn.action) return this.perform(facts, turn, turn.action);
    return this.deliver(turn);
  }

  /** Asks the model when the rules are lost. Otherwise the plain answer stands. */
  private async think(input: TurnInput, plain: TurnOutput): Promise<TurnOutput> {
    if (!plain.needsModel || !input.heard) return plain;
    this.busy = true;
    this.show({ status: "working" });
    const thought = await this.host.think(input.heard, input.facts, input.previous).catch(() => null);
    this.busy = false;
    if (!thought) return plain;
    if ("means" in thought) return takeReworded(input, thought.means) ?? plain;
    return { ...plain, say: `${thought.say}${menu(plain.state, input.facts)}` };
  }

  /** Acts while saying so, then reports what the account looks like now. */
  private async perform(before: AccountFacts, turn: TurnOutput, action: Action): Promise<void> {
    this.busy = true;
    this.state = turn.state;
    this.show({ status: "working", confirming: null });
    const lost: Acted = { after: null };
    const [{ after, problem }] = await Promise.all([this.host.act(action).catch(() => lost), this.speak(turn.say)]);
    this.busy = false;
    if (after && !problem) this.show({ done: action });
    await this.deliver(afterAction(before, after, action, turn.state, problem));
  }

  private async deliver(turn: TurnOutput): Promise<void> {
    if (this.view.status === "ended") return;
    this.state = turn.state;
    this.said = turn.say;
    this.show({ mode: turn.state.mode, confirming: turn.state.pending && turn.say.replace(/ Press 1 or say yes[^.]*\./, "") });
    const finished = await this.speak(turn.say);
    if (!finished) return;
    if (turn.end) this.hangUp();
    else this.show({ status: "listening" });
  }

  /** Resolves false if it was interrupted. */
  private async speak(text: string): Promise<boolean> {
    const speech = new AbortController();
    this.speech = speech;
    this.audio.prepare(text);
    for (const sentence of toSentences(text)) {
      if (speech.signal.aborted) return false;
      // The answer before it is worth reading for longer than this.
      const caption = sentence === ANYTHING_ELSE ? this.view.caption || sentence : sentence;
      this.show({ status: this.busy ? "working" : "speaking", caption });
      await this.audio.say(sentence, speech.signal);
    }
    return !speech.signal.aborted;
  }
}
