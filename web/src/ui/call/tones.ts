/** Sounds made on the spot: the bell of a ringing phone and the two-note tones of its keys. */

const KEY_TONES: Record<string, readonly [number, number]> = {
  "1": [697, 1209],
  "2": [697, 1336],
  "3": [697, 1477],
  "4": [770, 1209],
  "5": [770, 1336],
  "6": [770, 1477],
  "7": [852, 1209],
  "8": [852, 1336],
  "9": [852, 1477],
  "0": [941, 1336],
  "*": [941, 1209],
  "#": [941, 1477],
};

export function playKeyTone(context: AudioContext, output: AudioNode, key: string): void {
  const tones = KEY_TONES[key];
  if (!tones) return;
  const start = context.currentTime;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.11, start + 0.008);
  gain.gain.setValueAtTime(0.11, start + 0.16);
  gain.gain.linearRampToValueAtTime(0, start + 0.2);
  gain.connect(output);
  for (const frequency of tones) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    oscillator.start(start);
    oscillator.stop(start + 0.21);
  }
}

export const RING_OUT_MS = 2300;
const RING_OUT_TONES = [440, 480];

/** The tone a caller hears while the phone rings at the other end. */
export function playRingOut(context: AudioContext, output: AudioNode): void {
  const start = context.currentTime;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.07, start + 0.03);
  gain.gain.setValueAtTime(0.07, start + 1.6);
  gain.gain.linearRampToValueAtTime(0, start + 1.65);
  gain.connect(output);
  for (const frequency of RING_OUT_TONES) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    oscillator.start(start);
    oscillator.stop(start + 1.7);
  }
}

const RING_SECONDS = 1.8;
const PAUSE_SECONDS = 1.5;
const STRIKES_PER_SECOND = 24;
/** Two brass gongs, each with the uneven overtones that make a bell sound like a bell. */
const GONGS = [1046, 1318] as const;
const OVERTONES: readonly { ratio: number; level: number; decay: number }[] = [
  { ratio: 1, level: 1, decay: 5 },
  { ratio: 2.02, level: 0.62, decay: 8 },
  { ratio: 2.74, level: 0.45, decay: 11 },
  { ratio: 4.09, level: 0.28, decay: 17 },
  { ratio: 5.43, level: 0.16, decay: 26 },
];

/** One ring and the silence after it, ready to loop. */
export function makeRing(context: BaseAudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.floor(rate * (RING_SECONDS + PAUSE_SECONDS)), rate);
  const samples = buffer.getChannelData(0);
  const strikes = Math.floor(RING_SECONDS * STRIKES_PER_SECOND);
  for (let strike = 0; strike < strikes; strike++) {
    addStrike(samples, rate, strike / STRIKES_PER_SECOND, GONGS[strike % GONGS.length]);
  }
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] / peak) * 0.5;
  return buffer;
}

function addStrike(samples: Float32Array, rate: number, startSeconds: number, frequency: number): void {
  const start = Math.floor(startSeconds * rate);
  const length = Math.min(samples.length - start, Math.floor(rate * 0.9));
  for (const { ratio, level, decay } of OVERTONES) {
    const step = (2 * Math.PI * frequency * ratio) / rate;
    for (let i = 0; i < length; i++) {
      samples[start + i] += level * Math.sin(step * i) * Math.exp((-decay * i) / rate) * Math.min(1, i / 40);
    }
  }
}
