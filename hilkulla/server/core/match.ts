/**
 * Turns what a player typed into an entity.
 *
 * Order matters: exact own dataset → exact other dataset / left-out list → fuzzy.
 * That is what guarantees that a correctly written name never turns into another one.
 */
import type { Dataset } from "../../shared/data.ts";
import { damerau } from "./distance.ts";
import { compact, fold, normalize } from "./normalize.ts";

export const MAX_CHOICES = 3;

interface Term {
  strict: string;
  folded: string;
  length: number;
  entityId: string;
}

export interface MatchIndex {
  dataset: Dataset;
  terms: Term[];
  strict: Map<string, string[]>;
  folded: Map<string, string[]>;
  excluded: Map<string, { name: string; reason: string }>;
  generic: string[];
}

export type Recognition =
  | { kind: "match"; entityId: string }
  /** Several entities are spelled exactly like this ("George Bush"). */
  | { kind: "ambiguous"; entityIds: string[] }
  /** Misspelling: one clear suggestion, or up to three equally close ones. */
  | { kind: "suggest"; entityIds: string[] }
  | { kind: "otherDataset"; datasetId: string; entityId: string }
  | { kind: "excluded"; name: string; reason: string }
  | { kind: "none" };

export function buildIndex(dataset: Dataset): MatchIndex {
  const terms: Term[] = [];
  const strict = new Map<string, string[]>();
  const folded = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, id: string) => {
    const ids = map.get(key);
    if (!ids) map.set(key, [id]);
    else if (!ids.includes(id)) ids.push(id);
  };

  for (const entity of dataset.entities) {
    for (const spelling of [entity.name, ...entity.aliases]) {
      const s = compact(normalize(spelling));
      if (!s) continue;
      const f = fold(s);
      add(strict, s, entity.id);
      add(folded, f, entity.id);
      terms.push({ strict: s, folded: f, length: [...f].length, entityId: entity.id });
    }
  }

  const excluded = new Map<string, { name: string; reason: string }>();
  for (const item of dataset.excluded) {
    for (const spelling of [item.name, ...item.aliases]) {
      const key = fold(compact(normalize(spelling)));
      if (key && !folded.has(key)) excluded.set(key, { name: item.name, reason: item.reason });
    }
  }

  return { dataset, terms, strict, folded, excluded, generic: dataset.genericWords.map((w) => fold(normalize(w))) };
}

/** Finnish genitive back to nominative, for "ruotsin kieli" and friends. */
function nominativeGuesses(stem: string): string[] {
  const out = [stem];
  if (stem.endsWith("n")) {
    const base = stem.slice(0, -1);
    out.push(base);
    if (base.endsWith("e")) out.push(`${base.slice(0, -1)}i`); // suomen → suomi
    if (base.endsWith("nni")) out.push(`${base.slice(0, -3)}nti`); // englannin → englanti
    out.push(base.replace(/([kpt])(?=[aeiouyäö]$)/, "$1$1")); // kreikan → kreikka
  }
  return out;
}

/** The input as typed, then without filler words such as "joki" or "kieli". */
function variants(input: string, generic: readonly string[]): string[] {
  const normalized = normalize(input);
  const whole = compact(normalized);
  if (!whole) return [];
  const out = [whole];
  const words = normalized.split(" ");
  const kept = words.filter((w) => !generic.includes(fold(w)));
  if (kept.length > 0 && kept.length < words.length) out.push(...nominativeGuesses(kept.join("")));
  for (const word of generic) {
    const f = fold(whole);
    if (f.endsWith(word) && [...f].length - word.length >= 3) {
      out.push(...nominativeGuesses([...whole].slice(0, -word.length).join("")));
    }
  }
  return [...new Set(out.filter(Boolean))];
}

function exact(index: MatchIndex, key: string): string[] | undefined {
  return index.strict.get(key) ?? index.folded.get(fold(key));
}

/** How many typos a word of this length may contain. */
export function allowedDistance(length: number): number {
  if (length <= 3) return 0;
  return length <= 7 ? 1 : 2;
}

function fuzzy(index: MatchIndex, key: string): { entityIds: string[]; distance: number } | null {
  const input = fold(key);
  const inputLength = [...input].length;
  const best = new Map<string, number>();
  let min = Infinity;
  for (const term of index.terms) {
    const max = allowedDistance(Math.min(inputLength, term.length));
    if (max === 0) continue;
    const limit = Math.min(max, min);
    const d = damerau(input, term.folded, limit);
    if (d > limit) continue;
    if (d < min) min = d;
    const previous = best.get(term.entityId);
    if (previous === undefined || d < previous) best.set(term.entityId, d);
  }
  if (min === Infinity) return null;
  const entityIds = [...best].filter(([, d]) => d === min).map(([id]) => id);
  return { entityIds: entityIds.slice(0, MAX_CHOICES), distance: min };
}

export function recognize(input: string, own: MatchIndex, others: readonly MatchIndex[] = []): Recognition {
  const keys = variants(input, own.generic);
  if (keys.length === 0) return { kind: "none" };

  for (const key of keys) {
    const ids = exact(own, key);
    if (ids?.length === 1) return { kind: "match", entityId: ids[0]! };
    if (ids) return { kind: "ambiguous", entityIds: ids.slice(0, MAX_CHOICES) };
  }

  for (const key of keys) {
    const left = own.excluded.get(fold(key));
    if (left) return { kind: "excluded", name: left.name, reason: left.reason };
  }

  for (const other of others) {
    for (const key of variants(input, other.generic)) {
      const ids = exact(other, key);
      if (ids) return { kind: "otherDataset", datasetId: other.dataset.id, entityId: ids[0]! };
    }
  }

  let found: { entityIds: string[]; distance: number } | null = null;
  for (const key of keys) {
    const hit = fuzzy(own, key);
    if (hit && (!found || hit.distance < found.distance)) found = hit;
  }
  return found ? { kind: "suggest", entityIds: found.entityIds } : { kind: "none" };
}
