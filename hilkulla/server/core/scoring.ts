/** Scoring. Pure: values, times and rejections in, points out. */
import type { Direction, Scale } from "../../shared/data.ts";

export const MAX_TOP = 1200;
export const REJECTION_PENALTY = 0.2;
export const MAX_REJECTIONS = 3;

/** Better group must beat the next one by this much before the speed deduction... */
const GROUP_GAP = 10;
/**
 * ...and by at least this much after it. Two, not one: 1 point × 0.6 (two rejections) can vanish
 * in rounding and leave a better answer tied with a worse one.
 */
const FINAL_GAP = 2;

export interface ScoreContext {
  scale: Scale;
  direction: Direction;
  /** Every value in the dataset that clears the bar (after the uncertainty rule). */
  valid: readonly number[];
  answerMs: number;
  double: boolean;
}

export interface ScoredAnswer {
  playerId: string;
  value: number;
  elapsedMs: number;
  rejections: number;
  /** This player's golden jump doubles their own points. */
  golden?: boolean;
}

export interface Breakdown {
  /** 350–1000 by closeness to the bar. */
  base: number;
  bestOfRound: number;
  perfect: number;
  /** Adjustment that keeps better answers ahead of worse ones. Usually 0. */
  spacing: number;
  /** Zero or negative. */
  slow: number;
  /** Zero or negative. */
  rejected: number;
  /** Extra points from the double round or a golden jump. */
  doubled: number;
  total: number;
}

export interface PlayerScore extends Breakdown {
  playerId: string;
  closeness: number;
}

export function extremes(ctx: Pick<ScoreContext, "direction" | "valid">): { best: number; worst: number } {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of ctx.valid) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return ctx.direction === "min" ? { best: lo, worst: hi } : { best: hi, worst: lo };
}

/** 1 = the best possible answer in the dataset, 0 = the farthest valid one. */
export function closeness(value: number, ctx: Pick<ScoreContext, "scale" | "direction" | "valid">): number {
  const { best, worst } = extremes(ctx);
  if (best === worst) return 1;
  const f = ctx.scale === "log" ? Math.log : (x: number) => x;
  const c = 1 - Math.abs(f(value) - f(best)) / Math.abs(f(worst) - f(best));
  return Math.min(1, Math.max(0, c));
}

export function scoreRound(answers: readonly ScoredAnswer[], ctx: ScoreContext): PlayerScore[] {
  if (answers.length === 0) return [];
  const { best } = extremes(ctx);
  const better = ctx.direction === "min" ? (a: number, b: number) => a - b : (a: number, b: number) => b - a;
  /** Distinct values, best first. */
  const values = [...new Set(answers.map((a) => a.value))].sort(better);

  const parts = values.map((value, i) => {
    const c = closeness(value, ctx);
    return {
      closeness: c,
      base: Math.round(350 + 650 * c ** 3),
      bestOfRound: i === 0 ? 100 : 0,
      perfect: value === best ? 100 : 0,
    };
  });
  const raw = parts.map((p) => p.base + p.bestOfRound + p.perfect);
  const top = [...raw];
  for (let i = top.length - 2; i >= 0; i--) top[i] = Math.max(top[i]!, top[i + 1]! + GROUP_GAP);
  // Many near-identical answers could push the leader past the maximum; press the stack back down.
  let ceiling = MAX_TOP;
  for (let i = 0; i < top.length; i++) {
    top[i] = Math.min(top[i]!, ceiling);
    ceiling = top[i]! - GROUP_GAP;
  }

  return answers.map((a) => {
    const i = values.indexOf(a.value);
    const part = parts[i]!;
    const fastest = Math.min(...answers.filter((b) => b.value === a.value).map((b) => b.elapsedMs));
    const slow =
      a.elapsedMs === fastest
        ? 0
        : Math.min(50, Math.round(10 + (40 * (a.elapsedMs - fastest)) / ctx.answerMs));
    const below = top[i + 1];
    const score = Math.max(top[i]! - slow, below === undefined ? -Infinity : below + FINAL_GAP);
    const afterRejections = Math.round(score * (1 - REJECTION_PENALTY * a.rejections));
    // The two never add up: a golden jump cannot be called in the double round.
    const total = afterRejections * (ctx.double || a.golden ? 2 : 1);
    return {
      playerId: a.playerId,
      closeness: part.closeness,
      base: part.base,
      bestOfRound: part.bestOfRound,
      perfect: part.perfect,
      spacing: top[i]! - raw[i]!,
      slow: score - top[i]!,
      rejected: afterRejections - score,
      doubled: total - afterRejections,
      total,
    };
  });
}
