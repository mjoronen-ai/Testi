/** Timing of the reveal, shared so that the server knows when the show is over. */

export const REVEAL_MAX_MS = 15_000;

export interface RevealTimeline {
  /** When each rejected attempt hits the bar. */
  rejectAt: number[];
  /** When each accepted group takes off, worst first; the last one is the round's best. */
  jumpAt: number[];
  /** How long one jump takes, and the last one, which is shown in slow motion. */
  jumpMs: number;
  bestMs: number;
  /** When the best possible answer and the source appear; the reveal is over. */
  outroAt: number;
}

const INTRO_MS = 2200;
const REJECT_BUDGET = 3000;
const JUMP_BUDGET = 5100;
/** A held breath before the best one takes off. */
export const SUSPENSE_MS = 1100;
/** How long a failing run takes to reach and knock the bar. */
export const REJECT_MS = 900;
/** A phone hears of a jump this much after the host screen has finished showing it. */
export const SEEN_MARGIN_MS = 250;
/** The clapping beats at this pace, and speeds up towards the best jump of the round. */
export const CLAP_BEAT_MS = 520;
export const CLAP_FAST_MS = 180;
export const CLAP_BUILD_MS = 2400;

/** Time between two claps, when the best jump takes off in `untilBest` ms. */
export function clapBeat(untilBest: number | null): number {
  if (untilBest === null || untilBest <= 0 || untilBest >= CLAP_BUILD_MS) return CLAP_BEAT_MS;
  return Math.round(CLAP_FAST_MS + ((CLAP_BEAT_MS - CLAP_FAST_MS) * untilBest) / CLAP_BUILD_MS);
}
const BEST_JUMP_MS = 2000;
/** The landed athlete and the settling bar are given a moment before the outro. */
const AFTER_BEST_MS = 500;

export function revealTimeline(rejected: number, groups: number): RevealTimeline {
  let t = INTRO_MS;
  const rejectStep = rejected ? Math.min(900, REJECT_BUDGET / rejected) : 0;
  const rejectAt = Array.from({ length: rejected }, (_, i) => Math.round(t + i * rejectStep));
  if (rejected) t += rejected * rejectStep + 500;

  const before = Math.max(0, groups - 1);
  const jumpStep = before ? Math.min(1300, JUMP_BUDGET / before) : 0;
  const jumpMs = 900;
  const jumpAt: number[] = [];
  for (let i = 0; i < before; i++) jumpAt.push(Math.round(t + i * jumpStep));
  if (before) t += before * jumpStep;
  if (groups) {
    jumpAt.push(Math.round(t + SUSPENSE_MS));
    t += SUSPENSE_MS + BEST_JUMP_MS + AFTER_BEST_MS;
  }
  return { rejectAt, jumpAt, jumpMs, bestMs: BEST_JUMP_MS, outroAt: Math.round(t) };
}

export const jumpDuration = (timeline: RevealTimeline, index: number) =>
  index === timeline.jumpAt.length - 1 ? timeline.bestMs : timeline.jumpMs;

/* ---------- the raise contest ---------- */

/** The rules and the question, before the first bar. */
export const RAISE_INTRO_MS = 8000;
export const RAISE_ANSWER_MS = 20_000;
/** Everybody jumps at once, after each height. */
export const RAISE_JUMP_MS = 3500;
/** By now the jumps have been seen, and the phones may say how it went. */
export const RAISE_SEEN_MS = 1800;
