/** EU membership years from Wikidata. Names and spellings are shared with the country dataset. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT, packageJson, slugify, today, writeDataset } from "./lib.ts";
import { sparql } from "./wikidata.ts";

/** The European Economic Community started at the beginning of 1958. */
const FOUNDED = 1958;

export async function buildEuMembers() {
  const rows = await sparql(
    `SELECT ?code ?fi ?start ?end WHERE {
       ?c p:P463 ?st . ?st ps:P463 wd:Q458 ; pq:P580 ?start .
       OPTIONAL { ?st pq:P582 ?end }
       OPTIONAL { ?c wdt:P297 ?code }
       OPTIONAL { ?c rdfs:label ?fi FILTER(lang(?fi) = "fi") }
     }`,
    "eu-members",
  );
  const countries = JSON.parse(readFileSync(path.join(ROOT, "data/datasets/countries.json"), "utf8")) as {
    entities: { id: string; name: string; aliases: string[]; also?: string[]; familiarity: 1 | 2 | 3 }[];
    genericWords: string[];
  };
  const alpha3 = new Map(packageJson<{ cca2: string; cca3: string }[]>("world-countries").map((c) => [c.cca2, c.cca3]));

  const joined = new Map<string, { year: number; left?: number }>();
  for (const row of rows) {
    // The country code sometimes sits on another Wikidata item than the membership.
    const id = row.code ? slugify(alpha3.get(row.code) ?? "") : countries.entities.find((c) => c.name === row.fi)?.id;
    if (!id) continue;
    const year = Math.max(FOUNDED, new Date(row.start!).getUTCFullYear());
    const left = row.end ? new Date(row.end).getUTCFullYear() : undefined;
    const old = joined.get(id);
    if (!old || year < old.year) joined.set(id, { year, ...(left ? { left } : {}) });
  }

  const excluded: { name: string; aliases: string[]; reason: string }[] = [];
  const entities = countries.entities.flatMap((country) => {
    const membership = joined.get(country.id);
    if (!membership) {
      excluded.push({ name: country.name, aliases: country.aliases, reason: "ei ole EU:n jäsen." });
      return [];
    }
    if (membership.left) {
      excluded.push({ name: country.name, aliases: country.aliases, reason: `erosi EU:sta vuonna ${membership.left}.` });
      return [];
    }
    const { id, name, aliases, also, familiarity } = country;
    return [{ id, name, aliases, extra: also ?? [], familiarity, values: { joined: membership.year } }];
  });
  if (entities.length !== 27) throw new Error(`expected 27 EU members, found ${entities.length}`);

  writeDataset({
    id: "eu-members",
    name: "EU-maat",
    category: "history",
    noun: { as: "EU-maana", wanted: "EU-maata" },
    genericWords: countries.genericWords,
    metrics: [{
      id: "joined", unit: "", scale: "linear", uncertainty: 0, format: "year", step: 5, showDefinition: true,
      definition: "Liittymisvuosi; EEC:n perustajajäsenillä 1958.",
      source: { name: "Wikidata", url: "https://www.wikidata.org/wiki/Q458", date: today(), retrieved: today(), license: "CC0" },
    }],
    entities,
    excluded,
  });
}
