/** Finnish municipalities: population and land area from Statistics Finland. */
import { cleanAliases, download, slugify, today, writeDataset } from "./lib.ts";

const TABLE = "StatFin/vaerak/11ra.px";
const api = (lang: "fi" | "sv") => `https://pxdata.stat.fi/PXWeb/api/v1/${lang}/${TABLE}`;

interface Meta {
  variables: { code: string; values: string[]; valueTexts: string[] }[];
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
  const entities = codes.flatMap((code, i) => {
    const population = data.value[i * 2];
    const area = data.value[i * 2 + 1];
    // Merged municipalities have no figures in the latest year.
    if (!population || !area) return [];
    const name = nameOf(fi, code);
    return [{
      id: slugify(code),
      name,
      aliases: cleanAliases(name, [nameOf(sv, code)]),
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
    noun: { is: "Suomen kunta", wanted: "Suomen kuntaa" },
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
  });
}
