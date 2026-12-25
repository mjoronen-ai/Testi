/** Every sound is synthesised here with Web Audio. Only the host screen makes noise. */
import { storage } from "../net.ts";

let context: AudioContext | null = null;
let master: GainNode | null = null;
let muted = storage.get<boolean>("muted") ?? false;

/** Browsers allow sound only after a click or key press. */
export function unlockAudio() {
  if (!context) {
    try {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    } catch {
      return;
    }
  }
  if (context.state === "suspended") void context.resume();
}

/** For the background music, which schedules its own notes. */
export const audioGraph = () => (context && master && !muted ? { context, master } : null);

export const isMuted = () => muted;
export function setMuted(value: boolean) {
  muted = value;
  storage.set("muted", value);
}

interface Tone {
  type?: OscillatorType;
  from: number;
  to?: number;
  at?: number;
  length: number;
  volume?: number;
}

function tone({ type = "sine", from, to = from, at = 0, length, volume = 0.3 }: Tone) {
  if (!context || !master || muted) return;
  const start = context.currentTime + at;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

interface Noise {
  at?: number;
  length: number;
  volume?: number;
  filter: BiquadFilterType;
  from: number;
  to?: number;
  attack?: number;
}

function noise({ at = 0, length, volume = 0.3, filter, from, to = from, attack = 0.01 }: Noise) {
  if (!context || !master || muted) return;
  const start = context.currentTime + at;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * length), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const band = context.createBiquadFilter();
  band.type = filter;
  band.frequency.setValueAtTime(from, start);
  band.frequency.exponentialRampToValueAtTime(to, start + length);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  source.connect(band).connect(gain).connect(master);
  source.start(start);
}

const note = (from: number, at: number, length = 0.22, volume = 0.22) =>
  tone({ type: "triangle", from, at, length, volume });

export const sounds = {
  join: () => { note(523, 0, 0.1); note(784, 0.09, 0.14); },
  answered: () => tone({ from: 600, to: 1100, length: 0.1, volume: 0.25 }),
  /** Referee's whistle: answering opens. */
  whistle: () => {
    for (const f of [2350, 2420]) tone({ type: "triangle", from: f, to: f + 60, length: 0.45, volume: 0.12 });
    noise({ length: 0.45, filter: "bandpass", from: 2600, volume: 0.05 });
  },
  timeUp: () => { tone({ type: "sawtooth", from: 220, to: 180, length: 0.45, volume: 0.15 }); },
  rise: () => tone({ type: "triangle", from: 180, to: 520, length: 0.9, volume: 0.16 }),
  /** Loppukiri: two thumps. */
  heartbeat: () => {
    tone({ from: 90, to: 45, length: 0.14, volume: 0.5 });
    tone({ from: 80, to: 40, at: 0.17, length: 0.16, volume: 0.35 });
  },
  /** One beat of the crowd; more phones clapping make it fuller. */
  clap: (people: number) => {
    const hands = Math.min(9, Math.max(1, people));
    for (let i = 0; i < hands; i++) {
      noise({ at: Math.random() * 0.035, length: 0.06, filter: "bandpass", from: 1100 + Math.random() * 900, volume: 0.07 + 0.09 / hands });
    }
  },
  jump: () => noise({ length: 0.4, filter: "bandpass", from: 300, to: 2200, volume: 0.22, attack: 0.15 }),
  land: () => { tone({ from: 140, to: 50, length: 0.22, volume: 0.35 }); noise({ length: 0.12, filter: "lowpass", from: 500, volume: 0.15 }); },
  /** The bar rattling down. */
  knock: () => {
    [0, 0.09, 0.17, 0.23].forEach((at, i) => {
      tone({ type: "square", from: 410 - i * 30, to: 380 - i * 30, at, length: 0.09, volume: 0.14 / (i + 1) + 0.04 });
      tone({ type: "triangle", from: 1230 - i * 90, at, length: 0.07, volume: 0.08 });
    });
  },
  golden: () => [1319, 1760, 2637].forEach((f, i) => note(f, i * 0.06, 0.35, 0.09)),
  perfect: () => {
    [1047, 1319, 1568, 2093].forEach((f, i) => note(f, i * 0.07, 0.3, 0.14));
    noise({ length: 1.9, at: 0.15, filter: "bandpass", from: 900, to: 1500, volume: 0.2, attack: 0.4 });
  },
  cheer: () => {
    noise({ length: 1.9, filter: "bandpass", from: 900, to: 1500, volume: 0.22, attack: 0.5 });
    noise({ length: 1.5, at: 0.2, filter: "highpass", from: 2500, volume: 0.06, attack: 0.4 });
  },
  best: () => { [523, 659, 784].forEach((f, i) => note(f, i * 0.12)); note(1047, 0.38, 0.6, 0.28); },
  fanfare: () => {
    [392, 523, 659, 784].forEach((f, i) => note(f, i * 0.14, 0.2));
    [523, 659, 784, 1047].forEach((f) => note(f, 0.62, 0.9, 0.14));
    noise({ length: 2.2, at: 0.6, filter: "bandpass", from: 1100, to: 1600, volume: 0.2, attack: 0.6 });
  },
};
