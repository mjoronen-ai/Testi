import { FILM_NAMES, OBSCURE_FILMS, OTHER_FILMS, SERIES } from "./curation/films.ts";
import { cleanAliases, slugify, today, writeDataset } from "./lib.ts";
import { byTitle, namesOf } from "./wikidata.ts";
import { article, plainWikitext, stripComments } from "./wikipedia.ts";

const LIST = "List of highest-grossing films";
/** The fifty rows of the main table: article title and worldwide gross in dollars. */
function parseList(text: string): Map<string, number> {
  const start = text.indexOf('{| class="wikitable');
  const table = stripComments(text.slice(start, text.indexOf("\n|}", start)));
  const films = new Map<string, number>();
  for (const row of table.split("\n|-")) {
    const lines = row.split("\n");
    const at = lines.findIndex((l) => l.startsWith('! scope="row"'));
    if (at < 0) continue;
    const title = /\[\[([^\]|]+)/.exec(lines[at]!)?.[1];
    const money = lines.slice(at + 1).find((l) => l.startsWith("|") && l.includes("$"));
    if (!title || !money) throw new Error(`unreadable row: ${lines[at]}`);
    const sum = /#expr:([^}]*)/.exec(money)?.[1];
    const value = sum
      ? (sum.match(/[+-]?\d+/g) ?? []).reduce((total, n) => total + Number(n), 0)
      : Number(/\$([\d,]{9,})/.exec(money)?.[1]?.replaceAll(",", ""));
    if (!Number.isFinite(value) || value < 1e8) throw new Error(`no gross for ${title}: ${money}`);
    films.set(title, value);
  }
  if (films.size !== 50) throw new Error(`expected 50 films in the list, found ${films.size}`);
  return films;
}

/** The "gross" line of a film's infobox, as [low, high] dollars. */
export function parseGross(text: string): [number, number] | null {
  const line = /^\s*\|\s*gross\s*=\s*(.+)$/m.exec(plainWikitext(text))?.[1];
  if (!line) return null;
  const plain = line.replace(/<ref[\s\S]*$/, "").replace(/\{\{(?:US\$|USD)\|/gi, "$");
  const found = /\$\s?([\d.,]+)(?:\s?(?:–|-|—)\s?\$?([\d.,]+))?\s*(billion|million)?/i.exec(plain);
  if (!found) return null;
  const unit = found[3]?.toLowerCase() === "billion" ? 1e9 : found[3] ? 1e6 : 1;
  const number = (s: string) => Math.round(Number(s.replaceAll(",", "")) * unit);
  const low = number(found[1]!);
  const high = found[2] ? number(found[2]) : low;
  return low > 1e6 ? [low, high] : null;
}

export async function buildFilms() {
  const top = parseList(await article(LIST));
  const gross = new Map<string, [number, number]>([...top].map(([t, v]) => [t, [v, v]]));
  const missing: string[] = [];
  for (const title of OTHER_FILMS) {
    if (gross.has(title)) continue;
    const value = parseGross(await article(title, 0));
    if (value) gross.set(title, value);
    else missing.push(title);
  }
  // A gap is better than a guess.
  if (missing.length) console.warn(`films without a readable gross, left out: ${missing.join("; ")}`);

  const items = await byTitle([...gross.keys()], "films");
  const wikidata = await namesOf(items.map((i) => i.qid), "films");
  const entities = items.map((item) => {
    const [low, high] = gross.get(item.title)!;
    const curated = FILM_NAMES[item.title];
    const plainTitle = item.title.replace(/ \((?:\d{4} )?film\)$/, "");
    const name = curated?.name ?? (item.fi || plainTitle);
    // A remake shares its title with the original, so the bare title belongs to both.
    const remake = /\(\d{4}\)$/.test(name);
    return {
      id: slugify(item.title),
      name,
      aliases: cleanAliases(name, [...(curated?.aliases ?? []), ...(remake ? [] : [plainTitle, item.fi, item.en])]),
      extra: remake ? [] : [...item.aliases, ...(wikidata.get(item.qid)?.all ?? [])],
      familiarity: OBSCURE_FILMS.includes(item.title) ? 2 : 3,
      values: { gross: Math.round((low + high) / 2) },
      ...(low !== high ? { ranges: { gross: [low, high] } } : {}),
    };
  });

  const source = {
    name: "englanninkielinen Wikipedia",
    url: "https://en.wikipedia.org/wiki/List_of_highest-grossing_films",
    date: today(), retrieved: today(), license: "CC BY-SA 4.0",
  };
  writeDataset({
    id: "films",
    name: "Elokuvat",
    category: "entertainment",
    noun: { as: "elokuvana", wanted: "elokuvaa" },
    genericWords: ["elokuva", "leffa"],
    metrics: [
      {
        id: "gross", unit: "dollaria", scale: "log", uncertainty: 0.01, format: "approx", source, showDefinition: true,
        definition: "Maailmanlaajuiset lipputulot Yhdysvaltain dollareina, inflaatiota ei ole huomioitu.",
      },
    ],
    entities,
    groups: SERIES.flatMap(({ titles, ...group }) => {
      const members = titles.map(slugify).filter((id) => entities.some((e) => e.id === id));
      return members.length >= 2 ? [{ ...group, members, series: true }] : [];
    }),
  }, shortTitles);
}

/** "Avengers: Endgame" → "Endgame", "The Lion King" → "Lion King". */
function shortTitles(title: string): string[] {
  const bare = (t: string) => t.replace(/^(The|A) /, "");
  const subtitle = /(?:: | – )(.+)$/.exec(title)?.[1];
  return [bare(title), ...(subtitle ? [subtitle, bare(subtitle)] : [])].filter((t) => t !== title && t.length >= 4);
}
