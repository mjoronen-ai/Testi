/** Finnish municipalities: population and land area from Statistics Finland. */
import { cleanAliases, download, slugify, today, writeDataset } from "./lib.ts";
import { itemsBy, namesOf, sparql } from "./wikidata.ts";

const TABLE = "StatFin/vaerak/11ra.px";
const api = (lang: "fi" | "sv") => `https://pxdata.stat.fi/PXWeb/api/v1/${lang}/${TABLE}`;

interface Meta {
  variables: { code: string; values: string[]; valueTexts: string[] }[];
}

/** What people call them. */
const NICKNAMES: Record<string, string[]> = {
  Helsinki: ["Hesa", "Stadi"],
  Tampere: ["Manse"],
  "Koski Tl": ["Koski"],
  "Maarianhamina": ["Marianhamina"],
  Jyväskylä: ["Jyväs"],
};

/** From the municipal reforms of 1967 on, mergers are well recorded. */
const MODERN = 1967;

/** A former Finnish municipality in Wikidata. */
const FORMER = "wd:Q17468533";

/**
 * Municipalities that have been merged away, with the year and where they went, so that
 * a player who names one is told why it is not on the list.
 */
async function formerMunicipalities(current: ReadonlySet<string>) {
  const rows = await sparql(
    `SELECT ?fi ?sv (MAX(?end) AS ?ended) (GROUP_CONCAT(DISTINCT ?a; separator="|") AS ?next)
            (GROUP_CONCAT(DISTINCT ?b; separator="|") AS ?replaced) (GROUP_CONCAT(DISTINCT ?c; separator="|") AS ?merged) WHERE {
       ?item wdt:P31 ${FORMER} ; rdfs:label ?fi FILTER(lang(?fi) = "fi")
       OPTIONAL { ?item rdfs:label ?sv FILTER(lang(?sv) = "sv") }
       OPTIONAL { ?item p:P31/pq:P582 ?q } OPTIONAL { ?item wdt:P576 ?d }
       BIND(COALESCE(?q, ?d) AS ?end)
       OPTIONAL { ?item wdt:P156/rdfs:label ?a FILTER(lang(?a) = "fi") }
       OPTIONAL { ?item wdt:P1366/rdfs:label ?b FILTER(lang(?b) = "fi") }
       OPTIONAL { ?item wdt:P7888/rdfs:label ?c FILTER(lang(?c) = "fi") }
     } GROUP BY ?item ?fi ?sv`,
    "former-municipalities",
  );
  // A day after it ended, the municipality was part of the new one: 31.12.2008 means 2009.
  const merged = (date: string) => new Date(Date.parse(date) + 86_400_000).getUTCFullYear();
  const former = new Map<string, { sv: string; year: number; into: string }>();
  for (const r of rows) {
    const year = r.ended ? merged(r.ended) : 0;
    const old = former.get(r.fi!);
    // Only an unambiguous successor of a modern merger is named: older areas were often split.
    const successors = new Set([r.next, r.replaced, r.merged].flatMap((list) => (list ? list.split("|") : [])));
    const into = year >= MODERN && successors.size === 1 ? [...successors][0]! : "";
    if (!old || year > old.year) former.set(r.fi!, { sv: r.sv ?? "", year, into });
  }
  /** Where it is today, following later mergers. */
  const today = (name: string, seen = new Set<string>()): string => {
    if (current.has(name)) return name;
    const next = former.get(name)?.into;
    return next && !seen.has(name) ? today(next, seen.add(name)) : "";
  };
  return [...former]
    .filter(([name]) => !current.has(name))
    .map(([name, f]) => {
      const now = today(f.into);
      const when = f.year ? ` Se lakkasi vuonna ${f.year}.` : "";
      return {
        name,
        aliases: cleanAliases(name, [f.sv]),
        reason: now ? `ei ole enää oma kunta.${when} Nykyään se on osa kuntaa ${now}.` : `ei ole enää oma kunta.${when}`,
      };
    });
}

/** Population above which most players know the place, and somewhat fewer do. */
const WELL_KNOWN = 30000;
const FAIRLY_KNOWN = 9000;

export async function buildMunicipalities() {
  const fi = JSON.parse(await download(api("fi"), "muni-meta-fi.json")) as Meta;
  const sv = JSON.parse(await download(api("sv"), "muni-meta-sv.json")) as Meta;
  const region = fi.variables.find((v) => v.code.startsWith("alue"))!;
  const years = fi.variables.find((v) => v.code.startsWith("timeperiod") || v.code === "Vuosi")!;
  const year = years.values.at(-1)!;
  const codes = region.values.filter((v) => /^KU\d{3}$/.test(v));

  const query = {
    query: [
      { code: region.code, selection: { filter: "item", values: codes } },
      { code: "contentscode", selection: { filter: "item", values: ["vaerak-vaesto", "vaerak-maa_pa"] } },
      { code: years.code, selection: { filter: "item", values: [year] } },
    ],
    response: { format: "json-stat2" },
  };
  const data = JSON.parse(
    await download(api("fi"), `muni-${year}.json`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(query),
    }),
  ) as { id: string[]; size: number[]; value: (number | null)[]; updated?: string };
  if (data.size[0] !== codes.length || data.size[1] !== 2) throw new Error(`unexpected table shape ${data.size}`);

  const nameOf = (meta: Meta, code: string) => {
    const v = meta.variables.find((x) => x.code.startsWith("alue"))!;
    return v.valueTexts[v.values.indexOf(code)]!;
  };
  // Other names from Wikidata, found by the official municipality number.
  const items = await itemsBy(
    "P1203", codes.map((c) => c.slice(2)), "municipalities", `FILTER NOT EXISTS { ?item wdt:P31 ${FORMER} }`,
  );
  const wikidata = await namesOf([...new Set(items.values())], "municipalities");

  const entities = codes.flatMap((code, i) => {
    const population = data.value[i * 2];
    const area = data.value[i * 2 + 1];
    // Merged municipalities have no figures in the latest year.
    if (!population || !area) return [];
    // "Maarianhamina - Mariehamn" is one town with two names.
    const [name = "", ...others] = nameOf(fi, code).split(" - ");
    return [{
      id: slugify(code),
      name,
      aliases: cleanAliases(name, [...others, nameOf(sv, code).split(" - ")[0], ...(NICKNAMES[name] ?? [])]),
      extra: wikidata.get(items.get(code.slice(2)) ?? "")?.all ?? [],
      familiarity: population >= WELL_KNOWN ? 3 : population >= FAIRLY_KNOWN ? 2 : 1,
      values: { population, area: Math.round(area) },
    }];
  });

  const source = {
    name: "Tilastokeskus, väestörakenne (taulukko 11ra)",
    url: api("fi"),
    date: year, retrieved: today(), license: "CC BY 4.0",
  };
  writeDataset({
    id: "municipalities",
    name: "Kunnat",
    category: "finland",
    noun: { as: "Suomen kuntana", wanted: "Suomen kuntaa" },
    genericWords: ["kunta", "kaupunki"],
    metrics: [
      {
        id: "population", unit: "asukasta", unitSingular: "asukas", scale: "log", uncertainty: 0, format: "integer",
        source, showDefinition: true, definition: `Väkiluku 31.12.${year} (kuntajako 2026).`,
      },
      {
        id: "area", unit: "km²", scale: "log", uncertainty: 0, format: "integer", source, showDefinition: true,
        definition: "Maapinta-ala ilman vesialueita.",
      },
    ],
    entities,
    excluded: await formerMunicipalities(new Set(entities.map((e) => e.name))),
  });
}
