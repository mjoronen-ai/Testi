import { ALIASES, EXCLUDED, FAIRLY_KNOWN, MERGE, NAME_OVERRIDES, WELL_KNOWN } from "./curation/languages.ts";
import { cleanAliases, packageJson, packageVersion, today, writeDataset } from "./lib.ts";
import { itemsBy, namesOf } from "./wikidata.ts";

interface TerritoryInfo {
  _population: string;
  languagePopulation?: Record<string, { _populationPercent: string }>;
}

export async function buildLanguages() {
  const territories = packageJson<{ supplemental: { territoryInfo: Record<string, TerritoryInfo> } }>(
    "cldr-core/supplemental/territoryInfo.json",
  ).supplemental.territoryInfo;
  const names = packageJson<{ main: { fi: { localeDisplayNames: { languages: Record<string, string> } } } }>(
    "cldr-localenames-full/main/fi/languages.json",
  ).main.fi.localeDisplayNames.languages;

  const speakers = new Map<string, number>();
  for (const info of Object.values(territories)) {
    // One territory may list a language several times (scripts, nb/nn/no). Those are
    // largely the same people, so take the largest share instead of adding them up.
    const shares = new Map<string, number>();
    for (const [tag, { _populationPercent }] of Object.entries(info.languagePopulation ?? {})) {
      const base = tag.split("_")[0]!;
      const code = MERGE[base] ?? base;
      shares.set(code, Math.max(shares.get(code) ?? 0, Number(_populationPercent)));
    }
    for (const [code, share] of shares) {
      speakers.set(code, (speakers.get(code) ?? 0) + (Number(info._population) * share) / 100);
    }
  }

  // Names from Wikidata, found by ISO 639 code.
  const codes = [...speakers.keys()];
  const items = new Map([
    ...(await itemsBy("P218", codes.filter((c) => c.length === 2), "languages-1")),
    ...(await itemsBy("P220", codes.filter((c) => c.length === 3), "languages-3")),
  ]);
  const wikidata = await namesOf([...new Set(items.values())], "languages");

  const entities = [...speakers]
    .filter(([code, n]) => code !== "und" && n >= 10_000 && (NAME_OVERRIDES[code] ?? names[code]))
    .map(([code, n]) => {
      const name = NAME_OVERRIDES[code] ?? names[code]!;
      return {
        id: code,
        name,
        aliases: cleanAliases(name, [
          ...(ALIASES[code] ?? []),
          names[code],
          names[`${code}-alt-variant`],
          names[`${code}-alt-long`],
        ]),
        extra: wikidata.get(items.get(code) ?? "")?.all ?? [],
        familiarity: WELL_KNOWN.includes(code) ? 3 : FAIRLY_KNOWN.includes(code) ? 2 : 1,
        values: { speakers: Math.round(n) },
      };
    });

  writeDataset({
    id: "languages",
    name: "Kielet",
    category: "languages",
    noun: { as: "kielenä", wanted: "kieltä" },
    genericWords: ["kieli", "kielen", "kielet", "kieltä"],
    metrics: [
      {
        id: "speakers", unit: "ihmistä", scale: "log", uncertainty: 0.1, format: "approx",
        // Hundreds of languages: some obscure one is always within 10 % of any round number.
        zoneFamiliarity: 3,
        source: {
          name: `Unicode CLDR ${packageVersion("cldr-core")}, territoryInfo`,
          url: "https://cldr.unicode.org/", date: "2026-12-24", retrieved: today(), license: "Unicode-3.0",
        },
        definition: "Äidinkielenään tai toisena kielenään puhuvat yhteensä (arvio).",
        showDefinition: true,
      },
    ],
    entities: entities.sort((a, b) => a.name.localeCompare(b.name, "fi")),
    excluded: EXCLUDED,
  });
}
