import { load } from "js-yaml";
import { NOT_PRESIDENTS, PRESIDENTS } from "./curation/presidents.ts";
import { cleanAliases, download, slugify, today, writeDataset } from "./lib.ts";
import { namesOf, sparql } from "./wikidata.ts";

const URL = "https://raw.githubusercontent.com/unitedstates/congress-legislators/main/executive.yaml";

interface Term {
  type: string;
  start: string | Date;
  end: string | Date;
}
interface Person {
  id: { govtrack: number };
  name: { first: string; last: string };
  bio: { birthday: string | Date };
  terms: Term[];
}

const day = (value: string | Date) => new Date(value);

/** Whole years between two dates. */
function age(born: Date, on: Date): number {
  const years = on.getUTCFullYear() - born.getUTCFullYear();
  const before = on.getUTCMonth() < born.getUTCMonth() ||
    (on.getUTCMonth() === born.getUTCMonth() && on.getUTCDate() < born.getUTCDate());
  return before ? years - 1 : years;
}

export async function buildPresidents() {
  const people = load(await download(URL, "executive.yaml")) as Person[];
  // Everyone Wikidata says has held the office, for their other names.
  const rows = await sparql("SELECT ?item WHERE { ?item wdt:P39 wd:Q11696 . }", "presidents-ids");
  const wikidata = await namesOf(rows.map((r) => r.item!.slice(r.item!.lastIndexOf("/") + 1)), "presidents");
  const namesFor = (name: string) => [...wikidata.values()].find((n) => n.en === name || n.fi === name)?.all ?? [];

  const entities = [];
  for (const person of people) {
    const terms = person.terms.filter((t) => t.type === "prez").sort((a, b) => +day(a.start) - +day(b.start));
    if (terms.length === 0) continue;
    const known = PRESIDENTS[person.id.govtrack];
    if (!known) throw new Error(`no curation for ${person.name.first} ${person.name.last} (${person.id.govtrack})`);
    // A new stint starts only after a break; re-elections are not counted again.
    const stints = terms.filter((t, i) => i === 0 || +day(t.start) - +day(terms[i - 1]!.end) > 3 * 86_400_000);
    const years = stints.map((t) => day(t.start).getUTCFullYear());
    entities.push({
      id: slugify(known.name),
      name: known.name,
      aliases: cleanAliases(known.name, known.aliases),
      extra: namesFor(known.name),
      familiarity: known.familiarity,
      values: {
        inaugurated: years.length > 1 ? years : years[0]!,
        born: day(person.bio.birthday).getUTCFullYear(),
        age: age(day(person.bio.birthday), day(terms[0]!.start)),
      },
    });
  }
  if (entities.length !== Object.keys(PRESIDENTS).length) {
    throw new Error(`curation has ${Object.keys(PRESIDENTS).length} presidents, source ${entities.length}`);
  }

  const source = {
    name: "unitedstates/congress-legislators",
    url: "https://github.com/unitedstates/congress-legislators",
    date: today(), retrieved: today(), license: "CC0",
  };
  const common = { scale: "linear", uncertainty: 0, source } as const;

  writeDataset({
    id: "presidents",
    name: "Yhdysvaltain presidentit",
    category: "history",
    noun: { as: "Yhdysvaltain presidenttinä", wanted: "Yhdysvaltain presidenttiä" },
    genericWords: ["presidentti"],
    metrics: [
      {
        ...common, id: "inaugurated", unit: "", format: "year", step: 10, showDefinition: true,
        definition: "Vuosi, jona presidentti astui virkaan. Jatkokausia ei lasketa erikseen.",
      },
      { ...common, id: "born", unit: "", format: "year", step: 10, definition: "Presidentin syntymävuosi." },
      {
        ...common, id: "age", unit: "", step: 5, showDefinition: true,
        definition: "Ikä täysinä vuosina, kun presidentti astui virkaan ensimmäisen kerran.",
      },
    ],
    entities,
    excluded: NOT_PRESIDENTS,
  });
}
