/** Shared helpers for the data build scripts. */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DatasetSchema, type Dataset, type Entity } from "../../shared/data.ts";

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

/** Validates and writes one dataset. */
export function writeDataset(dataset: unknown): Dataset {
  const parsed = DatasetSchema.parse(dataset);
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
