/** Mountains, rivers and islands: a curated list, figures and Finnish names from Wikidata. */
import type { Metric } from "../../shared/data.ts";
import { ISLANDS, MOUNTAINS, RIVERS, type Selection } from "./curation/geography.ts";
import { cleanAliases, slugify, today, writeDataset } from "./lib.ts";
import { byTitle, quantities } from "./wikidata.ts";
import { article, infoboxMeasure } from "./wikipedia.ts";

/** A bigger disagreement than this between the sources means we cannot tell. */
const HOPELESS = 0.25;

interface Spec {
  id: string;
  name: string;
  noun: { is: string; wanted: string };
  genericWords: string[];
  selection: Selection;
  /** Wikidata property, and how many SI units make one of ours. */
  property: string;
  per: number;
  /** Infobox fields for the same figure in Wikipedia, tried in order. */
  fields: string[];
  metric: Omit<Metric, "source" | "format" | "showDefinition">;
}

const round = (value: number) => (value >= 100 ? Math.round(value) : Math.round(value * 10) / 10);
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)]!;
/** "Lena (river)" → "Lena". */
const bare = (title: string) => title.replace(/ \([^)]*\)$/, "");

async function build(spec: Spec) {
  const { well, fairly, obscure, names = {} } = spec.selection;
  const familiarity = new Map<string, 1 | 2 | 3>([
    ...well.map((t) => [t, 3] as const),
    ...fairly.map((t) => [t, 2] as const),
    ...obscure.map((t) => [t, 1] as const),
  ]);
  const items = await byTitle([...familiarity.keys()], spec.id);
  const figures = await quantities(items, spec.property, spec.id);

  const without: string[] = [];
  const unchecked: string[] = [];
  const excluded = [...(spec.selection.excluded ?? [])];
  const entities = [];
  for (const item of items) {
    const values = (figures.get(item.qid) ?? []).map((v) => round(v / spec.per));
    if (values.length === 0) {
      without.push(item.title);
      continue;
    }
    const curated = names[item.title];
    const name = curated?.name ?? (bare(item.fi) || bare(item.title));
    const aliases = cleanAliases(name, [...(curated?.aliases ?? []), item.fi, bare(item.title), bare(item.en), ...item.aliases]);
    const value = median(values);

    // Second opinion from the Wikipedia infobox.
    const measure = infoboxMeasure(await article(item.title, 0), spec.fields);
    const other = measure === null ? null : round(measure / spec.per);
    if (other === null) unchecked.push(item.title);
    const disagrees = other !== null && Math.abs(other - value) > Math.max(other, value) * HOPELESS;
    const trusted = spec.selection.trust?.[item.title];
    if (disagrees && !trusted) {
      console.warn(`${spec.id}: ${item.title}: Wikidata ${value}, Wikipedia ${other}; left out`);
      excluded.push({ name, aliases, reason: "lähteet ovat liian eri mieltä, joten se puuttuu pelistä." });
      continue;
    }
    // The other figure still counts in the player's favour through the range.
    const shown = disagrees && trusted === "wikipedia" ? other! : value;
    const all = other === null ? values : [...values, other];
    const [low, high] = [Math.min(...all), Math.max(...all)];
    entities.push({
      id: slugify(item.title),
      name,
      aliases,
      familiarity: familiarity.get(item.title)!,
      values: { [spec.metric.id]: shown },
      ...(high - low > high * spec.metric.uncertainty ? { ranges: { [spec.metric.id]: [low, high] as [number, number] } } : {}),
    });
  }
  if (without.length) console.warn(`${spec.id}: no figure in Wikidata, left out: ${without.join("; ")}`);
  if (unchecked.length) console.warn(`${spec.id}: no infobox figure to compare with: ${unchecked.join("; ")}`);

  const source = {
    name: "Wikidata, verrattu englanninkieliseen Wikipediaan", url: "https://www.wikidata.org/",
    date: today(), retrieved: today(), license: "CC0 (Wikidata), CC BY-SA 4.0 (Wikipedia)",
  };
  writeDataset({
    id: spec.id,
    name: spec.name,
    category: "nature",
    noun: spec.noun,
    genericWords: spec.genericWords,
    metrics: [{ ...spec.metric, source }],
    entities,
    excluded,
  });
}

export const buildMountains = () =>
  build({
    id: "mountains", name: "Vuoret", noun: { is: "vuori", wanted: "vuorta" },
    genericWords: ["vuori", "tunturi", "tulivuori"], selection: MOUNTAINS, property: "P2044", per: 1,
    fields: ["elevation_m", "elevation", "elevation_ft"],
    metric: {
      id: "elevation", unit: "m", scale: "linear", uncertainty: 0.01, step: 500, zoneFamiliarity: 2,
      definition: "Huipun korkeus merenpinnasta.",
    },
  });

export const buildRivers = () =>
  build({
    id: "rivers", name: "Joet", noun: { is: "joki", wanted: "jokea" },
    genericWords: ["joki", "virta", "river"], selection: RIVERS, property: "P2043", per: 1000,
    fields: ["length"],
    metric: {
      id: "length", unit: "km", scale: "log", uncertainty: 0.05, zoneFamiliarity: 3,
      definition: "Joen pituus Wikidatan mukaan; lähteet mittaavat jokia eri tavoin.",
    },
  });

export const buildIslands = () =>
  build({
    id: "islands", name: "Saaret", noun: { is: "saari", wanted: "saarta" },
    genericWords: ["saari", "island"], selection: ISLANDS, property: "P2046", per: 1e6,
    fields: ["area_land_km2", "area_km2", "area_total_km2", "area", "area_sqmi"],
    metric: {
      id: "area", unit: "km²", scale: "log", uncertainty: 0.04, zoneFamiliarity: 2,
      definition: "Saaren pinta-ala.",
    },
  });
