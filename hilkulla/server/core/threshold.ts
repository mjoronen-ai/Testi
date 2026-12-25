/** Which entities clear a bar, and which round numbers make a good bar. */
import type { Dataset, Direction, Entity, Metric, Question } from "../../shared/data.ts";
import { pick, type Rng } from "./random.ts";

export interface Qualification {
  ok: boolean;
  /** The value that is scored: the bar itself when the benefit of the doubt applies. */
  scored: number;
  /** The value that is shown. */
  actual: number;
  /** Accepted only because sources could disagree. */
  benefit: boolean;
}

export const valuesOf = (entity: Entity, metricId: string): number[] => {
  const v = entity.values[metricId];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
};

const clears = (v: number, bar: number, direction: Direction) => (direction === "min" ? v >= bar : v <= bar);

/** Is `v` close enough to the wrong side of the bar that sources could disagree? */
function inZone(entity: Entity, metric: Metric, v: number, bar: number, direction: Direction): boolean {
  const slack = Math.abs(bar) * metric.uncertainty;
  if (slack > 0 && (direction === "min" ? v >= bar - slack : v <= bar + slack)) return true;
  const range = entity.ranges?.[metric.id];
  return range !== undefined && (direction === "min" ? range[1] >= bar : range[0] <= bar);
}

/**
 * Null when the dataset has no value for the entity. With several values the one that helps
 * the player most (nearest the bar, but clearing it) is used.
 */
export function qualify(entity: Entity, metric: Metric, direction: Direction, bar: number): Qualification | null {
  const values = valuesOf(entity, metric.id);
  if (values.length === 0) return null;
  const closest = (list: number[]) => (direction === "min" ? Math.min(...list) : Math.max(...list));
  const farthest = (list: number[]) => (direction === "min" ? Math.max(...list) : Math.min(...list));

  const good = values.filter((v) => clears(v, bar, direction));
  if (good.length > 0) {
    const v = closest(good);
    return { ok: true, scored: v, actual: v, benefit: false };
  }
  const near = farthest(values);
  if (inZone(entity, metric, near, bar, direction)) return { ok: true, scored: bar, actual: near, benefit: true };
  return { ok: false, scored: near, actual: near, benefit: false };
}

export function qualifiers(
  dataset: Dataset,
  metric: Metric,
  direction: Direction,
  bar: number,
): { entity: Entity; q: Qualification }[] {
  const out: { entity: Entity; q: Qualification }[] = [];
  for (const entity of dataset.entities) {
    const q = qualify(entity, metric, direction, bar);
    if (q?.ok) out.push({ entity, q });
  }
  return out;
}

export const MIN_VALID = 10;
export const MAX_VALID_SHARE = 0.6;
export const MIN_FAMILIAR_VALID = 3;
/** For log scales: a famous miss within this factor of the bar counts as a trap. */
const TRAP_FACTOR = 1.25;
const MANTISSAS = [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2, 2.2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 7.5, 8, 9];

export interface BarCandidate {
  bar: number;
  valid: number;
}

/** Null if `bar` breaks one of the rules for a good question. */
export function assessBar(dataset: Dataset, metric: Metric, direction: Direction, bar: number): BarCandidate | null {
  let total = 0;
  let valid = 0;
  let familiarValid = 0;
  let trap = false;
  for (const entity of dataset.entities) {
    const values = valuesOf(entity, metric.id);
    if (values.length === 0) continue;
    total++;
    if (entity.familiarity >= metric.zoneFamiliarity) {
      // Disputed: the listed extremes would give different verdicts.
      const range = entity.ranges?.[metric.id];
      if (range && clears(range[0], bar, direction) !== clears(range[1], bar, direction)) return null;
      for (const v of values) {
        if (metric.uncertainty > 0 && Math.abs(v - bar) <= Math.abs(bar) * metric.uncertainty) return null;
      }
    }
    const good = values.some((v) => clears(v, bar, direction));
    if (good) {
      valid++;
      if (entity.familiarity === 3) familiarValid++;
    } else if (entity.familiarity === 3 && !trap) {
      trap = values.some((v) => isNearMiss(v, bar, metric));
    }
  }
  if (valid < MIN_VALID || valid > total * MAX_VALID_SHARE) return null;
  if (familiarValid < MIN_FAMILIAR_VALID || !trap) return null;
  return { bar, valid };
}

export function isNearMiss(value: number, bar: number, metric: Metric): boolean {
  if (metric.scale === "log") return value >= bar / TRAP_FACTOR && value <= bar * TRAP_FACTOR;
  return Math.abs(value - bar) <= (metric.step ?? 1);
}

function roundNumbers(dataset: Dataset, metric: Metric): number[] {
  const all = dataset.entities.flatMap((e) => valuesOf(e, metric.id));
  if (all.length === 0) return [];
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of all) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const out: number[] = [];
  if (metric.scale === "log") {
    for (let k = Math.floor(Math.log10(Math.max(lo, 1))); k <= Math.ceil(Math.log10(hi)); k++) {
      for (const m of MANTISSAS) {
        const n = Math.round(m * 10 ** k);
        // Only whole numbers: 1,1 × 10⁹ is 1100000000.0000002 in floating point.
        if (n >= lo && n <= hi && Math.abs(n - m * 10 ** k) < 1e-6 * n) out.push(n);
      }
    }
  } else {
    const step = metric.step ?? 1;
    for (let n = Math.ceil(lo / step) * step; n <= hi; n += step) out.push(n);
  }
  return [...new Set(out)];
}

export function barCandidates(dataset: Dataset, question: Pick<Question, "metric" | "direction">): BarCandidate[] {
  const metric = metricOf(dataset, question.metric);
  return roundNumbers(dataset, metric)
    .map((bar) => assessBar(dataset, metric, question.direction, bar))
    .filter((c): c is BarCandidate => c !== null);
}

export function metricOf(dataset: Dataset, id: string): Metric {
  const metric = dataset.metrics.find((m) => m.id === id);
  if (!metric) throw new Error(`dataset ${dataset.id} has no metric ${id}`);
  return metric;
}

export type Difficulty = "easy" | "mixed" | "hard";

/**
 * How far from the bar the first answer everybody knows may be, counted in valid answers.
 * Otherwise the round rewards knowing rarities instead of knowing how big things are.
 */
export const FAMILIAR_WITHIN: Record<Difficulty, number> = { easy: 3, mixed: 8, hard: Infinity };

/** 1 = the valid answer nearest the bar is a familiar one; Infinity = none is. */
export function familiarRank(dataset: Dataset, metric: Metric, direction: Direction, bar: number): number {
  const valid = qualifiers(dataset, metric, direction, bar);
  const familiar = valid.filter((x) => x.entity.familiarity === 3).map((x) => x.q.scored);
  if (familiar.length === 0) return Infinity;
  const first = direction === "min" ? Math.min(...familiar) : Math.max(...familiar);
  return 1 + valid.filter((x) => (direction === "min" ? x.q.scored < first : x.q.scored > first)).length;
}

const barCache = new WeakMap<Dataset, Map<string, (BarCandidate & { rank: number })[]>>();

/** Every bar the question can have, with how soon a familiar answer comes. */
function allBars(dataset: Dataset, question: Question): (BarCandidate & { rank: number })[] {
  let cache = barCache.get(dataset);
  if (!cache) barCache.set(dataset, (cache = new Map()));
  let bars = cache.get(question.id);
  if (!bars) {
    const metric = metricOf(dataset, question.metric);
    const { direction, thresholds } = question;
    const candidates = thresholds === "auto"
      ? barCandidates(dataset, question)
      : thresholds.map((bar) => ({ bar, valid: qualifiers(dataset, metric, direction, bar).length }));
    bars = candidates.map((c) => ({ ...c, rank: familiarRank(dataset, metric, direction, c.bar) }));
    cache.set(question.id, bars);
  }
  return bars;
}

/** The bars that are fair at this difficulty. */
export const fairBars = (dataset: Dataset, question: Question, difficulty: Difficulty): BarCandidate[] =>
  allBars(dataset, question).filter((c) => c.rank <= FAMILIAR_WITHIN[difficulty]);

/** Draw a bar. Easy games favour bars many answers clear, hard games the opposite. */
export function drawBar(
  dataset: Dataset,
  question: Question,
  rng: Rng,
  difficulty: Difficulty,
  used: ReadonlySet<string>,
): number | null {
  let pool: BarCandidate[] = fairBars(dataset, question, difficulty);
  // Only reached when the game has no fair question at all to offer.
  if (pool.length === 0) pool = allBars(dataset, question);
  const fresh = pool.filter((c) => !used.has(barKey(question.id, c.bar)));
  if (fresh.length > 0) pool = fresh;
  if (pool.length === 0) return null;
  if (difficulty !== "mixed" && pool.length > 1) {
    const sorted = [...pool].sort((a, b) => b.valid - a.valid);
    const half = Math.ceil(sorted.length / 2);
    pool = difficulty === "easy" ? sorted.slice(0, half) : sorted.slice(-half);
  }
  return pick(pool, rng).bar;
}

export const barKey = (questionId: string, bar: number) => `${questionId}@${bar}`;
