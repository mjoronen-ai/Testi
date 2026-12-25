/** Shared helpers for the data build scripts. */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DatasetSchema, type Dataset, type Entity } from "../../shared/data.ts";
import { foldedKey } from "../../server/core/normalize.ts";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);

export const today = () => new Date().toISOString().slice(0, 10);

export function packageJson<T>(specifier: string): T {
  return require(specifier) as T;
}

export const packageVersion = (name: string) =>
  (JSON.parse(readFileSync(path.join(ROOT, "node_modules", name, "package.json"), "utf8")) as { version: string })
    .version;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Fetches, waiting patiently when the server asks us to slow down. */
async function fetchPolitely(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: { "User-Agent": "hilkulla-data-build/1.0", ...init?.headers },
    });
    if (![429, 502, 503, 504].includes(res.status)) return res;
    if (attempt === 8) return res;
    const asked = Number(res.headers.get("retry-after")) || 0;
    await sleep(Math.max(asked, 10 * attempt) * 1000);
  }
}

/** Downloads once and keeps the file in .cache/, so a rebuild is repeatable offline. */
export async function download(url: string, name: string, init?: RequestInit, pauseMs = 0): Promise<string> {
  const file = path.join(ROOT, ".cache", name);
  if (existsSync(file) && !process.argv.includes("--refresh")) return readFileSync(file, "utf8");
  const res = await fetchPolitely(url, init);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${url}`);
  const text = await res.text();
  if (pauseMs) await sleep(pauseMs);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  return text;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      if (row.length > 1) rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

export const slugify = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Unique aliases, without repeating the name. */
export function cleanAliases(name: string, aliases: (string | undefined)[]): string[] {
  const seen = new Set([name.toLocaleLowerCase("fi")]);
  const out: string[] = [];
  for (const alias of aliases) {
    const a = alias?.trim();
    if (!a || seen.has(a.toLocaleLowerCase("fi"))) continue;
    seen.add(a.toLocaleLowerCase("fi"));
    out.push(a);
  }
  return out;
}

export function familiarityFrom(id: string, known: readonly string[], obscure: readonly string[] = []): Entity["familiarity"] {
  return known.includes(id) ? 3 : obscure.includes(id) ? 1 : 2;
}

/** Is a name from an open source something a player could mean by typing it? */
function usable(alias: string): boolean {
  const key = foldedKey(alias);
  // Codes ("FI", "FIN"), symbols and single syllables collide far too easily.
  if ([...key].length < 3 || /^\p{Lu}{1,3}$/u.test(alias)) return false;
  return [...alias].length <= 45 && /^[\p{Script=Latin}\p{M}\p{N}\p{P}\p{Zs}&+]+$/u.test(alias);
}

/** An entity as a builder hands it over; the schema checks the figures when it is written. */
interface DraftEntity {
  id: string;
  name: string;
  aliases: string[];
  also?: string[];
  extra?: (string | undefined)[];
  [figures: string]: unknown;
}

interface Draft {
  entities: DraftEntity[];
  groups?: { name: string; aliases: string[] }[];
  excluded?: { name: string; aliases: string[] }[];
}

/** Short forms of one spelling that players use: "Mount Everest" → "Everest". */
export type Derive = (spelling: string) => string[];

/**
 * Settles which spellings each entity gets, so that no added spelling can mean something else.
 *
 * - A group name wins over an alias, so that the player gets to choose.
 * - A derived short form is dropped when it is another entity's name or curated alias. Two
 *   entities may share one ("Lion King"): the game then asks which.
 * - `extra` spellings from the sources become `also`, and only those that are unambiguous.
 */
export function pruneExtras(draft: Draft, derive?: Derive): DraftEntity[] {
  const claim = (map: Map<string, Set<string>>, spelling: string, id: string) => {
    const key = foldedKey(spelling);
    (map.get(key) ?? map.set(key, new Set()).get(key)!).add(id);
  };
  const keysOf = (list: { name: string; aliases: string[] }[] = []) =>
    new Set(list.flatMap((g) => [g.name, ...g.aliases].map(foldedKey)));
  const grouped = keysOf(draft.groups);
  const leftOut = keysOf(draft.excluded);

  const own = new Map<string, Set<string>>();
  for (const e of draft.entities) for (const s of [e.name, ...e.aliases]) claim(own, s, e.id);
  const onlyOwn = (key: string, id: string) => [...(own.get(key) ?? [])].every((other) => other === id);

  const entities = draft.entities.map((entity) => {
    const aliases = entity.aliases.filter((a) => !grouped.has(foldedKey(a)));
    const seen = new Set([entity.name, ...aliases].map(foldedKey));
    for (const short of [entity.name, ...aliases].flatMap((s) => derive?.(s) ?? [])) {
      const key = foldedKey(short);
      if ([...key].length < 3 || seen.has(key) || grouped.has(key) || leftOut.has(key) || !onlyOwn(key, entity.id)) continue;
      seen.add(key);
      aliases.push(short);
    }
    return { ...entity, aliases };
  });

  for (const e of entities) for (const s of e.aliases) claim(own, s, e.id);
  const extras = new Map<string, Set<string>>();
  for (const e of entities) for (const s of e.extra ?? []) if (s && usable(s.trim())) claim(extras, s, e.id);

  return entities.map(({ extra, ...entity }) => {
    const seen = new Set([entity.name, ...entity.aliases].map(foldedKey));
    const also = (extra ?? []).flatMap((raw) => {
      const s = raw?.trim();
      if (!s || !usable(s)) return [];
      const key = foldedKey(s);
      if (seen.has(key) || grouped.has(key) || leftOut.has(key) || own.has(key) || extras.get(key)!.size > 1) return [];
      seen.add(key);
      return [s];
    });
    return also.length ? { ...entity, also } : entity;
  });
}

/** Validates and writes one dataset. */
export function writeDataset(dataset: Draft & Record<string, unknown>, derive?: Derive): Dataset {
  const parsed = DatasetSchema.parse({ ...dataset, entities: pruneExtras(dataset, derive) });
  const file = path.join(ROOT, "data", "datasets", `${parsed.id}.json`);
  mkdirSync(path.dirname(file), { recursive: true });
  const { entities, ...head } = parsed;
  // One entity per line keeps diffs readable.
  const json =
    JSON.stringify(head, null, 2).replace(/\n}$/, "") +
    `,\n  "entities": [\n${entities.map((e) => `    ${JSON.stringify(e)}`).join(",\n")}\n  ]\n}\n`;
  writeFileSync(file, json);
  console.log(`${parsed.id}: ${entities.length} entities -> ${path.relative(ROOT, file)}`);
  return parsed;
}
