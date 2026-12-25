/** Wikidata access: resolve curated English Wikipedia titles and read their quantities. */
import { createHash } from "node:crypto";
import { download, parseCsv } from "./lib.ts";

const ENDPOINT = "https://query.wikidata.org/sparql";

export async function sparql(query: string, name: string): Promise<Record<string, string>[]> {
  // The cache key follows the query, so an edited list is fetched again.
  const key = createHash("sha1").update(query).digest("hex").slice(0, 10);
  const csv = await download(`${ENDPOINT}?query=${encodeURIComponent(query)}`, `wd-${name}-${key}.csv`, {
    headers: { Accept: "text/csv" },
  });
  const [head = [], ...rows] = parseCsv(csv);
  return rows.map((row) => Object.fromEntries(head.map((column, i) => [column, row[i] ?? ""])));
}

export interface Item {
  qid: string;
  title: string;
  fi: string;
  en: string;
  aliases: string[];
  /** Number of Wikipedia editions: a rough measure of fame. */
  links: number;
}

const literal = (text: string, lang = "en") => `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"@${lang}`;

/**
 * Items behind Wikipedia titles, in the order given. Titles are English ones, or Finnish
 * ones prefixed "fi:" for places English Wikipedia does not cover. Fails if one is missing.
 */
export async function byTitle(titles: readonly string[], name: string): Promise<Item[]> {
  const found = new Map<string, Record<string, string>>();
  for (const [wiki, prefix] of [["en", ""], ["fi", "fi:"]] as const) {
    const wanted = titles.filter((t) => t.startsWith("fi:") === (wiki === "fi")).map((t) => t.slice(prefix.length));
    if (!wanted.length) continue;
    const rows = await sparql(
      `SELECT ?title ?item ?fi ?en ?links (GROUP_CONCAT(DISTINCT ?alt; separator="|") AS ?alts) WHERE {
        VALUES ?title { ${wanted.map((t) => literal(t, wiki)).join(" ")} }
        ?article schema:about ?item ; schema:isPartOf <https://${wiki}.wikipedia.org/> ; schema:name ?title .
        ?item wikibase:sitelinks ?links .
        OPTIONAL { ?item rdfs:label ?fi FILTER(lang(?fi) = "fi") }
        OPTIONAL { ?item rdfs:label ?en FILTER(lang(?en) = "en") }
        OPTIONAL { ?item skos:altLabel ?alt FILTER(lang(?alt) = "fi") }
      } GROUP BY ?title ?item ?fi ?en ?links`,
      wiki === "en" ? `${name}-items` : `${name}-items-fi`,
    );
    for (const row of rows) found.set(prefix + row.title!, row);
  }
  const missing = titles.filter((t) => !found.has(t));
  if (missing.length) throw new Error(`${name}: no Wikidata item for ${missing.join(", ")}`);
  return titles.map((title) => {
    const r = found.get(title)!;
    return {
      title,
      qid: r.item!.replace(/^.*\//, ""),
      fi: r.fi ?? "",
      en: r.en ?? "",
      aliases: (r.alts ?? "").split("|").filter(Boolean),
      links: Number(r.links),
    };
  });
}

/**
 * Best-rank values of a quantity, converted to SI base units (metres, square metres,
 * seconds). Several values mean that sources disagree.
 */
export async function quantities(items: readonly Item[], property: string, name: string): Promise<Map<string, number[]>> {
  const rows = await sparql(
    `SELECT ?item ?v WHERE {
      VALUES ?item { ${items.map((i) => `wd:${i.qid}`).join(" ")} }
      ?item p:${property} ?st . ?st a wikibase:BestRank ; psn:${property}/wikibase:quantityAmount ?v .
    }`,
    `${name}-${property}`,
  );
  const out = new Map<string, number[]>();
  for (const r of rows) {
    const qid = r.item!.replace(/^.*\//, "");
    out.set(qid, [...(out.get(qid) ?? []), Number(r.v)]);
  }
  return out;
}

export interface Names {
  fi: string;
  en: string;
  /** Finnish and English labels and alternative names. */
  all: string[];
}

const chunks = <T>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const qidOf = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);

/** Every Finnish and English name Wikidata has for the items. */
export async function namesOf(qids: string[], name: string): Promise<Map<string, Names>> {
  const out = new Map<string, Names>();
  for (const [i, part] of chunks(qids, 80).entries()) {
    const rows = await sparql(
      `SELECT ?item ?fi ?en (GROUP_CONCAT(DISTINCT ?fa; separator="|") AS ?fiAlt)
              (GROUP_CONCAT(DISTINCT ?ea; separator="|") AS ?enAlt) WHERE {
         VALUES ?item { ${part.map((q) => `wd:${q}`).join(" ")} }
         OPTIONAL { ?item rdfs:label ?fi FILTER(lang(?fi) = "fi") }
         OPTIONAL { ?item rdfs:label ?en FILTER(lang(?en) = "en") }
         OPTIONAL { ?item skos:altLabel ?fa FILTER(lang(?fa) = "fi") }
         OPTIONAL { ?item skos:altLabel ?ea FILTER(lang(?ea) = "en") }
       } GROUP BY ?item ?fi ?en`,
      `${name}-names-${i}`,
    );
    for (const row of rows) {
      const fi = row.fi ?? "";
      const en = row.en ?? "";
      out.set(qidOf(row.item!), {
        fi,
        en,
        all: [fi, en, ...(row.fiAlt ?? "").split("|"), ...(row.enAlt ?? "").split("|")].filter(Boolean),
      });
    }
  }
  return out;
}

/** Finds items by an identifier property such as an ISO code. Returns identifier -> QID. */
export async function itemsBy(property: string, values: string[], name: string, constraint = ""): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [i, part] of chunks(values, 150).entries()) {
    const rows = await sparql(
      `SELECT ?item ?value WHERE {
         VALUES ?value { ${part.map((v) => JSON.stringify(v)).join(" ")} }
         ?item wdt:${property} ?value . ${constraint}
       }`,
      `${name}-ids-${i}`,
    );
    // Several items can carry one code; the oldest (lowest number) is the usual subject.
    for (const row of rows) {
      const qid = qidOf(row.item!);
      const old = out.get(row.value!);
      if (!old || Number(qid.slice(1)) < Number(old.slice(1))) out.set(row.value!, qid);
    }
  }
  return out;
}
