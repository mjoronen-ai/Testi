/** Timing of the reveal, shared so that the server knows when the show is over. */

export const REVEAL_MAX_MS = 15_000;

export interface RevealTimeline {
  /** When each rejected attempt hits the bar. */
  rejectAt: number[];
  /** When each accepted group takes off, worst first; the last one is the round's best. */
  jumpAt: number[];
  /** How long one jump takes. */
  jumpMs: number;
  /** When the best possible answer and the source appear; the reveal is over. */
  outroAt: number;
}

const INTRO_MS = 2200;
const REJECT_BUDGET = 3200;
const JUMP_BUDGET = 6000;
/** A held breath before the best one takes off. */
export const SUSPENSE_MS = 1100;
const BEST_JUMP_MS = 1600;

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
    t += SUSPENSE_MS + BEST_JUMP_MS;
  }
  return { rejectAt, jumpAt, jumpMs, outroAt: Math.round(t) };
}
