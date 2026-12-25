/**
 * A quiet loop for the lobby and the answering time, synthesised like every other sound.
 * Notes are scheduled a little ahead, so that a busy page does not make it stutter.
 */
import { storage } from "../net.ts";
import { audioGraph } from "./sound.ts";

const BPM = 92;
/** One eighth note. */
const STEP = 60 / BPM / 2;
/** C, A minor, F, G: a bass note and four chord tones per bar. */
const BARS = [
  { bass: 130.81, chord: [261.63, 329.63, 392.0, 440.0] },
  { bass: 110.0, chord: [220.0, 261.63, 329.63, 392.0] },
  { bass: 87.31, chord: [174.61, 220.0, 261.63, 329.63] },
  { bass: 98.0, chord: [196.0, 246.94, 293.66, 329.63] },
];
/** Which chord tone is plucked on each eighth of a bar. */
const PLUCKS = [null, 0, null, 2, 1, null, 3, null];

let level = storage.get<number>("music") ?? 0.4;
let playing = false;
let timer: number | undefined;
let bus: GainNode | null = null;
let step = 0;
let nextAt = 0;

export const musicLevel = () => level;
export function setMusicLevel(value: number) {
  level = value;
  storage.set("music", value);
}

function note(context: AudioContext, type: OscillatorType, frequency: number, at: number, length: number, volume: number) {
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(bus!);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function schedule() {
  const graph = audioGraph();
  if (!graph) return;
  const { context, master } = graph;
  if (!bus || bus.context !== context) {
    bus = context.createGain();
    bus.connect(master);
  }
  bus.gain.value = level * 0.45;
  if (level === 0) return;
  // After a pause, start again from now instead of catching up.
  if (nextAt < context.currentTime) nextAt = context.currentTime + 0.05;
  for (; nextAt < context.currentTime + 0.3; nextAt += STEP, step++) {
    const bar = BARS[Math.floor(step / 8) % BARS.length]!;
    const eighth = step % 8;
    if (eighth === 0 || eighth === 4) note(context, "sine", bar.bass, nextAt, STEP * 3, 0.3);
    const pluck = PLUCKS[eighth];
    if (pluck !== null && pluck !== undefined) note(context, "triangle", bar.chord[pluck]!, nextAt, STEP * 1.6, 0.13);
  }
}

export function playMusic(on: boolean) {
  if (on === playing) return;
  playing = on;
  window.clearInterval(timer);
  if (on) {
    nextAt = 0;
    timer = window.setInterval(schedule, 100);
  } else if (bus) {
    // Notes already scheduled fade out with their bus.
    bus.gain.setTargetAtTime(0, bus.context.currentTime, 0.15);
    bus = null;
  }
}
