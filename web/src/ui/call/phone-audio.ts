import recorded from "./clips.json";
import { clipName, readingTime, toSentences } from "./sentences";
import { makeRing, playKeyTone, playRingOut, RING_OUT_MS } from "./tones";

/** Sentences with a recording. The rest are spoken by the browser. */
const RECORDED = new Set<string>(recorded);
/** Browser voices closest to the recordings, best first. */
const CLOSEST_VOICES = [/Ryan.*Natural/, /Google UK English Male/, /Daniel/, /Arthur/, /en-GB/];
const LOADING_LIMIT_MS = 4000;

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    if (signal.aborted) done();
    else signal.addEventListener("abort", done);
  });
}

/** Browsers only allow this once the page has been touched. */
function vibrate(pattern: number | number[]): void {
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern);
}

function closestVoice(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  for (const wanted of CLOSEST_VOICES) {
    const match = voices.find((voice) => wanted.test(`${voice.name} ${voice.lang}`));
    if (match) return match;
  }
  return null;
}

/** Everything the browser's phone plays. Must be opened by a click, which is when browsers allow sound. */
export class PhoneAudio {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private ring: AudioBufferSourceNode | null = null;
  private readonly cache = new Map<string, Promise<AudioBuffer | null>>();
  private muted = false;
  private release: (() => void) | null = null;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly isMuted = (): boolean => this.muted;

  /** There is one line. Whoever takes it ends the call before. */
  claim(release: () => void): void {
    if (this.release !== release) this.release?.();
    this.release = release;
  }

  open(): void {
    if (typeof AudioContext === "undefined") return;
    if (!this.context) {
      this.context = new AudioContext();
      this.output = this.context.createGain();
      this.output.gain.value = this.muted ? 0 : 1;
      this.output.connect(this.context.destination);
    }
    void this.context.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.output && this.context) this.output.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.02);
    if (muted && typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    for (const listener of this.listeners) listener();
  }

  startRinging(): void {
    if (!this.context || !this.output || this.ring) return;
    this.ring = this.context.createBufferSource();
    this.ring.buffer = makeRing(this.context);
    this.ring.loop = true;
    this.ring.connect(this.output);
    this.ring.start();
    vibrate([700, 900, 700, 900, 700]);
  }

  /** What you hear while you wait for the other side to pick up. */
  async ringOut(): Promise<void> {
    if (this.context && this.output) playRingOut(this.context, this.output);
    await new Promise((resolve) => setTimeout(resolve, RING_OUT_MS));
  }

  stopRinging(): void {
    this.ring?.stop();
    this.ring = null;
    vibrate(0);
  }

  press(key: string): void {
    if (this.context && this.output) playKeyTone(this.context, this.output, key);
  }

  /** Loads the recordings for these words before they are needed. */
  prepare(text: string): void {
    for (const sentence of toSentences(text)) void this.load(sentence);
  }

  /** Says one sentence and resolves when it has been said. Falls back to the browser's own voice, then to silence. */
  async say(sentence: string, signal: AbortSignal): Promise<void> {
    const buffer = await this.load(sentence);
    if (signal.aborted) return;
    if (buffer && this.context && this.output) return this.playBuffer(buffer, signal);
    if (!this.muted && typeof speechSynthesis !== "undefined") return this.speakAloud(sentence, signal);
    return pause(readingTime(sentence), signal);
  }

  close(): void {
    this.stopRinging();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    void this.context?.close();
    this.context = null;
    this.output = null;
  }

  private load(sentence: string): Promise<AudioBuffer | null> {
    const cached = this.cache.get(sentence);
    if (cached) return cached;
    const name = clipName(sentence);
    const context = this.context;
    if (!context || !RECORDED.has(name)) return Promise.resolve(null);
    const loading = fetch(`/voice/${name}.mp3`, { signal: AbortSignal.timeout(LOADING_LIMIT_MS) })
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error("missing recording"))))
      .then((bytes) => context.decodeAudioData(bytes))
      .catch(() => {
        // Spoken by the browser instead; forget the failure so the next play tries again.
        this.cache.delete(sentence);
        return null;
      });
    this.cache.set(sentence, loading);
    return loading;
  }

  private playBuffer(buffer: AudioBuffer, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const source = this.context!.createBufferSource();
      source.buffer = buffer;
      source.connect(this.output!);
      const stop = () => source.stop();
      source.onended = () => {
        signal.removeEventListener("abort", stop);
        resolve();
      };
      signal.addEventListener("abort", stop);
      source.start();
    });
  }

  private speakAloud(sentence: string, signal: AbortSignal): Promise<void> {
    const spoken = new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(sentence);
      utterance.lang = "en-GB";
      utterance.voice = closestVoice();
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      signal.addEventListener("abort", () => speechSynthesis.cancel(), { once: true });
      speechSynthesis.speak(utterance);
    });
    // Some browsers have the interface but no voices, and never report the end.
    return Promise.race([spoken, pause(readingTime(sentence) * 2 + 1500, signal)]);
  }
}

/** The page's only phone. */
export const phone = new PhoneAudio();
