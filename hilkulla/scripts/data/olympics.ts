/** Summer Olympics host cities, years and Finnish names from Wikidata. */
import { slugify, cleanAliases, today, writeDataset } from "./lib.ts";
import { byTitle, namesOf, sparql, type Item } from "./wikidata.ts";

const HOSTS = [
  "Athens", "Paris", "St. Louis", "London", "Stockholm", "Antwerp", "Amsterdam", "Los Angeles", "Berlin",
  "Helsinki", "Melbourne", "Rome", "Tokyo", "Mexico City", "Munich", "Montreal", "Moscow", "Seoul",
  "Barcelona", "Atlanta", "Sydney", "Beijing", "Rio de Janeiro",
];
/** Big cities people guess that have not hosted the summer games. */
const NEVER = [
  "Madrid", "Istanbul", "New York", "Kööpenhamina", "Praha", "Budapest", "Toronto", "Chicago", "Dubai", "Buenos Aires",
  "Wien", "Zürich", "Delhi", "Kairo", "Varsova", "Lissabon",
];
/** Not hosts of a summer games so far; a player who names one is told why. */
const FUTURE = ["Brisbane"];
const WINTER_ONLY = [
  "Chamonix", "St. Moritz", "Lake Placid, New York", "Garmisch-Partenkirchen", "Oslo", "Cortina d'Ampezzo",
  "Squaw Valley, California", "Innsbruck", "Grenoble", "Sapporo", "Sarajevo", "Calgary", "Albertville",
  "Lillehammer", "Nagano (city)", "Salt Lake City", "Turin", "Vancouver", "Sochi", "Pyeongchang County", "Milan",
];
const OTHER_NAMES: Record<string, string[]> = {
  "Beijing": ["Beijing"], "Rio de Janeiro": ["Rio"], "Mexico City": ["Mexico City", "Mexico", "Méxicon kaupunki", "Meksikon kaupunki"],
  "St. Louis": ["Saint Louis"], "Antwerp": ["Antwerpen"], "Los Angeles": ["LA"], "Munich": ["Munich", "München"],
};
const FAIRLY_KNOWN = ["St. Louis", "Antwerp"];

export async function buildOlympicCities() {
  const items = await byTitle([...HOSTS, ...FUTURE, ...WINTER_ONLY], "olympic-cities");
  const byTitleName = new Map(items.map((i) => [i.title, i]));
  const rows = await sparql(
    `SELECT ?year ?city WHERE {
       VALUES ?city { ${HOSTS.map((t) => `wd:${byTitleName.get(t)!.qid}`).join(" ")} }
       ?games wdt:P3450 wd:Q159821 .
       # Only games that were actually held have participants.
       ?games wdt:P1132 ?participants .
       ?games wdt:P580 ?start . BIND(YEAR(?start) AS ?year)
       ?games wdt:P276 ?place . ?place wdt:P131* ?city .
     }`,
    "olympic-years",
  );
  const years = new Map<string, Set<number>>();
  for (const row of rows) {
    const qid = row.city!.split("/").pop()!;
    const year = Number(row.year);
    (years.get(qid) ?? years.set(qid, new Set()).get(qid)!).add(year);
  }

  const names = (item: Item) => {
    const name = item.fi || item.title;
    return { name, aliases: cleanAliases(name, [...(OTHER_NAMES[item.title] ?? []), item.title, item.en, ...item.aliases]) };
  };
  const wikidata = await namesOf(HOSTS.map((t) => byTitleName.get(t)!.qid), "olympic-cities");

  const entities = HOSTS.map((title) => {
    const item = byTitleName.get(title)!;
    const held = [...(years.get(item.qid) ?? [])].sort((a, b) => a - b);
    if (held.length === 0) throw new Error(`olympic-cities: no summer games found for ${title}`);
    return {
      id: slugify(title),
      ...names(item),
      extra: wikidata.get(item.qid)?.all ?? [],
      familiarity: FAIRLY_KNOWN.includes(title) ? 2 : 3,
      values: { hosted: held.length === 1 ? held[0]! : held },
    };
  });
  const excluded = [
    ...FUTURE.map((t) => ({ ...names(byTitleName.get(t)!), reason: "isännöi kesäkisoja vasta tulevaisuudessa." })),
    ...WINTER_ONLY.map((t) => ({ ...names(byTitleName.get(t)!), reason: "ei ole isännöinyt kesäkisoja." })),
    ...NEVER.map((name) => ({ name, aliases: [] as string[], reason: "ei ole isännöinyt kesäkisoja." })),
  ];

  writeDataset({
    id: "olympic-cities",
    name: "Olympiakaupungit",
    category: "sport",
    noun: { as: "kesäolympialaisten isäntäkaupunkina", wanted: "kesäolympiakaupunkia" },
    genericWords: ["kaupunki"],
    metrics: [{
      id: "hosted", unit: "", scale: "linear", uncertainty: 0, format: "year", step: 4, showDefinition: true,
      definition: "Vuosi, jona kaupunki on järjestänyt kesäolympialaiset (Tokion 2020 kisat pidettiin 2021).",
      source: { name: "Wikidata", url: "https://www.wikidata.org/wiki/Q159821", date: today(), retrieved: today(), license: "CC0" },
    }],
    entities,
    excluded,
  });
}
