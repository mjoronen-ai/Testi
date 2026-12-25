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

const literal = (text: string) => `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"@en`;

/** Items behind English Wikipedia titles, in the order given. Fails if one does not resolve. */
export async function byTitle(titles: readonly string[], name: string): Promise<Item[]> {
  const rows = await sparql(
    `SELECT ?title ?item ?fi ?en ?links (GROUP_CONCAT(DISTINCT ?alt; separator="|") AS ?alts) WHERE {
      VALUES ?title { ${titles.map(literal).join(" ")} }
      ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title .
      ?item wikibase:sitelinks ?links .
      OPTIONAL { ?item rdfs:label ?fi FILTER(lang(?fi) = "fi") }
      OPTIONAL { ?item rdfs:label ?en FILTER(lang(?en) = "en") }
      OPTIONAL { ?item skos:altLabel ?alt FILTER(lang(?alt) = "fi") }
    } GROUP BY ?title ?item ?fi ?en ?links`,
    `${name}-items`,
  );
  const found = new Map(rows.map((r) => [r.title!, r]));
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
