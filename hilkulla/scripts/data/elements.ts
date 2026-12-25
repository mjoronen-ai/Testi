import { ALIASES, FAIRLY_KNOWN, FINNISH_NAMES, NOT_ELEMENTS, WELL_KNOWN } from "./curation/elements.ts";
import { cleanAliases, download, today, writeDataset } from "./lib.ts";
import { namesOf, sparql } from "./wikidata.ts";

const URL = "https://raw.githubusercontent.com/Bowserinator/Periodic-Table-JSON/master/PeriodicTableJSON.json";

interface Element {
  number: number;
  symbol: string;
  name: string;
  melt: number | null;
}

/** Above einsteinium the source's melting points are predictions, not measurements. */
const LAST_MEASURED = 99;

export async function buildElements() {
  const { elements } = JSON.parse(await download(URL, "periodic-table.json")) as { elements: Element[] };
  const real = elements.filter((e) => e.number <= FINNISH_NAMES.length);
  if (real.length !== FINNISH_NAMES.length) throw new Error(`expected ${FINNISH_NAMES.length} elements`);

  // Names from Wikidata, found by atomic number.
  const rows = await sparql(
    "SELECT ?item ?number WHERE { ?item wdt:P31 wd:Q11344 ; wdt:P1086 ?number . }",
    "elements-ids",
  );
  const items = new Map(rows.map((r) => [Number(r.number), r.item!.slice(r.item!.lastIndexOf("/") + 1)]));
  const wikidata = await namesOf([...items.values()], "elements");

  const entities = real.map((e) => {
    const name = FINNISH_NAMES[e.number - 1]!;
    const hasMelt = e.melt !== null && e.number <= LAST_MEASURED;
    return {
      id: e.symbol.toLowerCase(),
      name,
      aliases: cleanAliases(name, [...(ALIASES[e.symbol] ?? []), e.name, e.symbol]),
      extra: wikidata.get(items.get(e.number) ?? "")?.all ?? [],
      familiarity: WELL_KNOWN.includes(e.symbol) ? 3 : FAIRLY_KNOWN.includes(e.symbol) ? 2 : 1,
      values: {
        number: e.number,
        ...(hasMelt ? { melting: Math.round((e.melt! - 273.15) * 10) / 10 } : {}),
      },
    };
  });

  const source = {
    name: "Periodic-Table-JSON (Bowserinator), perustuu Wikipediaan",
    url: "https://github.com/Bowserinator/Periodic-Table-JSON",
    date: today().slice(0, 4), retrieved: today(), license: "CC BY-SA",
  };

  writeDataset({
    id: "elements",
    name: "Alkuaineet",
    category: "science",
    noun: { as: "alkuaineena", wanted: "alkuainetta" },
    genericWords: ["alkuaine", "metalli"],
    metrics: [
      {
        id: "number", unit: "", scale: "linear", uncertainty: 0, step: 5, source,
        definition: "Alkuaineen järjestysluku eli protonien määrä.",
      },
      {
        id: "melting", unit: "°C", scale: "linear", uncertainty: 0.02, step: 100, source,
        definition: "Sulamispiste normaalipaineessa (hiili ja arseeni sublimoituvat).",
      },
    ],
    entities,
    excluded: NOT_ELEMENTS,
  });
}
