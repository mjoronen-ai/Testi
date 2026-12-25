/**
 * Turns what a player typed into an entity.
 *
 * Order matters: exactly written → series name → without diacritics → left-out list →
 * other datasets → fuzzy. That is what guarantees that a correctly written name never turns
 * into another one.
 */
import type { Dataset } from "../../shared/data.ts";
import { damerau } from "./distance.ts";
import { compact, fold, normalize } from "./normalize.ts";

export const MAX_CHOICES = 3;

interface Term {
  strict: string;
  folded: string;
  length: number;
  /** Either an entity or a series. */
  entityId?: string;
  group?: Group;
}

interface Group {
  entityIds: string[];
  series: boolean;
}

export interface MatchIndex {
  dataset: Dataset;
  /** What a misspelling is compared with: names, aliases and series names. */
  terms: Term[];
  strict: Map<string, string[]>;
  folded: Map<string, string[]>;
  groups: Map<string, Group>;
  excluded: Map<string, { name: string; reason: string }>;
  generic: string[];
}

export type Recognition =
  | { kind: "match"; entityId: string }
  /** Several entities are spelled exactly like this ("George Bush", "Harry Potter"). */
  | { kind: "ambiguous"; entityIds: string[]; series?: boolean }
  /** Misspelling: one clear suggestion, or up to three equally close ones. */
  | { kind: "suggest"; entityIds: string[]; series?: boolean }
  /** Not in this list, but spelled exactly like something in others. */
  | { kind: "otherDataset"; found: { datasetId: string; entityId: string }[] }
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
  const term = (spelling: string, target: Pick<Term, "entityId" | "group">) => {
    const s = compact(normalize(spelling));
    if (!s) return null;
    const f = fold(s);
    terms.push({ strict: s, folded: f, length: [...f].length, ...target });
    return { s, f };
  };

  for (const entity of dataset.entities) {
    for (const spelling of [entity.name, ...entity.aliases]) {
      const keys = term(spelling, { entityId: entity.id });
      if (!keys) continue;
      add(strict, keys.s, entity.id);
      add(folded, keys.f, entity.id);
    }
    // Further spellings from the sources count when written exactly, but invite no guessing.
    for (const spelling of entity.also ?? []) {
      const s = compact(normalize(spelling));
      if (!s) continue;
      add(strict, s, entity.id);
      add(folded, fold(s), entity.id);
    }
  }

  const groups = new Map<string, Group>();
  for (const item of dataset.groups) {
    const group = { entityIds: item.members, series: item.series ?? false };
    for (const spelling of [item.name, ...item.aliases]) {
      const keys = term(spelling, { group });
      if (keys) groups.set(keys.f, group);
    }
  }

  const excluded = new Map<string, { name: string; reason: string }>();
  for (const item of dataset.excluded) {
    for (const spelling of [item.name, ...item.aliases]) {
      const key = fold(compact(normalize(spelling)));
      if (key && !folded.has(key)) excluded.set(key, { name: item.name, reason: item.reason });
    }
  }

  return {
    dataset, terms, strict, folded, groups, excluded,
    generic: dataset.genericWords.map((w) => fold(normalize(w))),
  };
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

function exact(index: MatchIndex, keys: readonly string[]): Recognition | null {
  const found = (ids: string[]): Recognition =>
    ids.length === 1 ? { kind: "match", entityId: ids[0]! } : { kind: "ambiguous", entityIds: ids.slice(0, MAX_CHOICES) };
  for (const key of keys) {
    const ids = index.strict.get(key);
    if (ids) return found(ids);
  }
  for (const key of keys) {
    const group = index.groups.get(fold(key));
    if (group) return { kind: "ambiguous", ...group };
  }
  for (const key of keys) {
    const ids = index.folded.get(fold(key));
    if (ids) return found(ids);
  }
  return null;
}

/** How many typos a word of this length may contain. */
export function allowedDistance(length: number): number {
  if (length <= 3) return 0;
  return length <= 7 ? 1 : 2;
}

function fuzzy(index: MatchIndex, key: string): (Group & { distance: number }) | null {
  const input = fold(key);
  const inputLength = [...input].length;
  let hits: Term[] = [];
  let min = Infinity;
  for (const term of index.terms) {
    const max = allowedDistance(Math.min(inputLength, term.length));
    if (max === 0) continue;
    const limit = Math.min(max, min);
    const d = damerau(input, term.folded, limit);
    if (d > limit) continue;
    if (d < min) {
      min = d;
      hits = [];
    }
    hits.push(term);
  }
  if (min === Infinity) return null;
  const groups = hits.flatMap((t) => t.group ?? []);
  const ids = [...new Set([...groups.flatMap((g) => g.entityIds), ...hits.flatMap((t) => t.entityId ?? [])])];
  return {
    entityIds: groups.length ? ids : ids.slice(0, MAX_CHOICES),
    series: groups.some((g) => g.series),
    distance: min,
  };
}

export function recognize(input: string, own: MatchIndex, others: readonly MatchIndex[] = []): Recognition {
  const keys = variants(input, own.generic);
  if (keys.length === 0) return { kind: "none" };

  const known = exact(own, keys);
  if (known) return known;

  for (const key of keys) {
    const left = own.excluded.get(fold(key));
    if (left) return { kind: "excluded", name: left.name, reason: left.reason };
  }

  const elsewhere = others.flatMap((other) => {
    const hit = exact(other, variants(input, other.generic));
    if (hit?.kind !== "match" && hit?.kind !== "ambiguous") return [];
    const entityId = hit.kind === "match" ? hit.entityId : hit.entityIds[0]!;
    return [{ datasetId: other.dataset.id, entityId }];
  });
  if (elsewhere.length) return { kind: "otherDataset", found: elsewhere };

  let found: (Group & { distance: number }) | null = null;
  for (const key of keys) {
    const hit = fuzzy(own, key);
    if (hit && (!found || hit.distance < found.distance)) found = hit;
  }
  if (!found) return { kind: "none" };
  return { kind: "suggest", entityIds: found.entityIds, ...(found.series ? { series: true } : {}) };
}
