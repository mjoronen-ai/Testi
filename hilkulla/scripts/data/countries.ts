import {
  ALIASES, ALSO_OFFICIALLY, BORDER_OVERRIDES, DEFAULT_REASON, INTERNAL_NEIGHBOURS, NAME_OVERRIDES, NOT_COUNTRIES,
  OBSCURE, TERRITORY_REASONS, WELL_KNOWN, WIKIDATA_ITEMS,
} from "./curation/countries.ts";
import { itemsBy, namesOf } from "./wikidata.ts";
import {
  cleanAliases, download, familiarityFrom, packageJson, packageVersion, parseCsv, slugify, today, writeDataset,
} from "./lib.ts";

interface WorldCountry {
  cca2: string;
  cca3: string;
  independent: boolean;
  area: number;
  borders: string[];
  name: { common: string };
  translations: { fin: { common: string; official: string } };
}

const POPULATION_URL = "https://raw.githubusercontent.com/datasets/population/master/data/population.csv";

export async function buildCountries() {
  const all = packageJson<WorldCountry[]>("world-countries");
  const independent = all.filter((c) => c.independent);
  const independentCodes = new Set(independent.map((c) => c.cca3));

  const cldr = packageJson<{ main: { fi: { localeDisplayNames: { territories: Record<string, string> } } } }>(
    "cldr-localenames-full/main/fi/territories.json",
  ).main.fi.localeDisplayNames.territories;

  // World Bank population, latest year per country.
  const population = new Map<string, { year: number; value: number }>();
  for (const [, code, year, value] of parseCsv(await download(POPULATION_URL, "population.csv")).slice(1)) {
    const old = population.get(code!);
    if (!old || Number(year) > old.year) population.set(code!, { year: Number(year), value: Number(value) });
  }
  const year = Math.max(...[...population.values()].map((p) => p.year));
  const territoryInfo = packageJson<{ supplemental: { territoryInfo: Record<string, { _population: string }> } }>(
    "cldr-core/supplemental/territoryInfo.json",
  ).supplemental.territoryInfo;

  const letters = (name: string) => [...name.matchAll(/\p{L}/gu)].length;

  // Every Finnish and English name Wikidata has, found by ISO code.
  const items = await itemsBy("P298", independent.map((c) => c.cca3), "countries");
  for (const [code, qid] of Object.entries(WIKIDATA_ITEMS)) items.set(code, qid);
  const wikidata = await namesOf([...new Set(items.values())], "countries");

  const entities = independent.map((c) => {
    const code = c.cca3;
    const name = NAME_OVERRIDES[code] ?? cldr[c.cca2];
    if (!name) throw new Error(`no Finnish name for ${code}`);

    let pop = population.get(code)?.value;
    if (pop === undefined && code === "VAT") pop = Number(territoryInfo.VA!._population);
    if (pop === undefined) console.warn(`  no population for ${code} (${name})`);

    const listed = c.borders.filter((b) => !INTERNAL_NEIGHBOURS.includes(b));
    const borders = BORDER_OVERRIDES[code]?.value ?? listed.filter((b) => independentCodes.has(b)).length;
    const borderRange = BORDER_OVERRIDES[code]?.range ?? [borders, Math.max(borders, listed.length)];

    const counts = [...new Set([name, ...(ALSO_OFFICIALLY[code] ?? [])].map(letters))];

    const ranges: Record<string, [number, number]> = {};
    if (borderRange[0] !== borderRange[1]) ranges.borders = borderRange;
    // Sources disagree widely about the Philippines' land area.
    if (code === "PHL") ranges.area = [300000, c.area];

    return {
      id: slugify(code),
      name,
      aliases: cleanAliases(name, [
        ...(ALIASES[code] ?? []),
        c.translations.fin.common,
        c.translations.fin.official,
        cldr[c.cca2],
        cldr[`${c.cca2}-alt-variant`],
        cldr[`${c.cca2}-alt-short`],
        c.name.common,
      ]),
      extra: wikidata.get(items.get(code) ?? "")?.all ?? [],
      familiarity: familiarityFrom(code, WELL_KNOWN, OBSCURE),
      values: {
        area: c.area,
        ...(pop === undefined ? {} : { population: pop }),
        borders,
        letters: counts.length === 1 ? counts[0]! : counts,
      },
      ...(Object.keys(ranges).length ? { ranges } : {}),
    };
  });

  const excluded = all
    .filter((c) => !c.independent)
    .map((c) => {
      // CLDR calls Palestine "Palestiinalaisalue", which nobody types.
      const name = c.cca3 === "PSE" ? "Palestiina" : (cldr[c.cca2] ?? c.translations.fin.common);
      return {
        name,
        aliases: cleanAliases(name, [c.translations.fin.common, cldr[c.cca2], c.name.common]),
        reason: TERRITORY_REASONS[c.cca3] ?? DEFAULT_REASON,
      };
    });

  const retrieved = today();
  const wc = {
    name: "world-countries (mledoze)",
    url: "https://github.com/mledoze/countries",
    date: "2025-02-26",
    retrieved,
    license: "ODbL-1.0",
  };

  writeDataset({
    id: "countries",
    name: "Maat",
    category: "geography",
    noun: { as: "maana", wanted: "maata" },
    genericWords: [],
    metrics: [
      {
        id: "area", unit: "km²", scale: "log", uncertainty: 0.015, source: wc,
        definition: "Itsenäisen maan pinta-ala sisävesineen.",
      },
      {
        id: "population", unit: "ihmistä", scale: "log", uncertainty: 0.02, format: "approx",
        source: {
          name: "Maailmanpankki, SP.POP.TOTL (Vatikaani: Unicode CLDR)",
          url: "https://data.worldbank.org/indicator/SP.POP.TOTL",
          date: String(year), retrieved, license: "CC BY 4.0",
        },
        definition: `Maassa asuvien määrä, arvio vuodelle ${year}.`,
      },
      {
        id: "borders", unit: "rajanaapuria", unitSingular: "rajanaapuri", scale: "linear", uncertainty: 0, step: 1, source: wc,
        // Some lesser known country is disputed at almost every count; it gets the benefit of the doubt.
        zoneFamiliarity: 3,
        definition: "Itsenäiset maat, joiden kanssa on yhteinen maaraja.", showDefinition: true,
      },
      {
        id: "letters", unit: "kirjainta", scale: "linear", uncertainty: 0, step: 1,
        source: {
          name: `Unicode CLDR ${packageVersion("cldr-localenames-full")}, suomenkieliset maannimet`,
          url: "https://cldr.unicode.org/", date: "2026-12-24", retrieved, license: "Unicode-3.0",
        },
        definition: "Suomenkielisen nimen kirjaimet, ei välejä eikä yhdysmerkkejä.", showDefinition: true,
      },
    ],
    entities: entities.sort((a, b) => a.name.localeCompare(b.name, "fi")),
    excluded: [
      ...excluded,
      ...NOT_COUNTRIES.filter((n) => !excluded.some((e) => e.name === n.name)),
    ],
  });
}
