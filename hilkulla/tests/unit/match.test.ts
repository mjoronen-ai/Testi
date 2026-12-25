import { describe, expect, it } from "vitest";
import { damerau } from "../../server/core/distance.ts";
import { recognize, type Recognition } from "../../server/core/match.ts";
import { fold, normalize } from "../../server/core/normalize.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const content = loadContent();
const index = (id: string) => content.datasets.get(id)!;
const all = [...content.datasets.values()];

function find(dataset: string, input: string): Recognition {
  const own = index(dataset);
  return recognize(input, own, all.filter((d) => d !== own));
}

const names = (dataset: string, ids: string[]) =>
  ids.map((id) => index(dataset).dataset.entities.find((e) => e.id === id)!.name);

function nameOfMatch(dataset: string, input: string): string {
  const r = find(dataset, input);
  if (r.kind !== "match") throw new Error(`"${input}" → ${JSON.stringify(r)}`);
  return names(dataset, [r.entityId])[0]!;
}

describe("normalisation", () => {
  it("ignores case, width, punctuation and extra spaces", () => {
    expect(normalize("  Ｕｕｓｉ-Seelanti!! ")).toBe("uusi seelanti");
    expect(fold("tšekki åäö")).toBe("tsekki aao");
  });

  it("counts a transposition as one edit", () => {
    expect(damerau("saksa", "saska", 2)).toBe(1);
    expect(damerau("irlanti", "islanti", 2)).toBe(1);
    expect(damerau("abc", "xyzq", 2)).toBe(3);
  });
});

describe("trap pairs", () => {
  const pairs: [string, string][] = [
    ["Tanska", "Ranska"], ["Irlanti", "Islanti"], ["Iran", "Irak"], ["Gambia", "Sambia"],
    ["Slovakia", "Slovenia"], ["Niger", "Nigeria"], ["Mali", "Malta"], ["Itävalta", "Itä-Timor"],
    ["Guinea", "Guinea-Bissau"], ["Kongo-Brazzaville", "Kongon demokraattinen tasavalta"],
  ];
  for (const [a, b] of pairs) {
    it(`never turns ${a} into ${b} or back`, () => {
      for (const name of [a, b]) {
        for (const spelling of [name, name.toLowerCase(), name.toUpperCase(), ` ${name} `]) {
          expect(nameOfMatch("countries", spelling)).toBe(name);
        }
      }
    });
  }
});

describe("every spelling in every dataset", () => {
  for (const own of all) {
    const id = own.dataset.id;
    it(`${id}: names and aliases are recognised as written, also without diacritics`, () => {
      const problems: string[] = [];
      for (const entity of own.dataset.entities) {
        for (const spelling of [entity.name, ...entity.aliases, fold(normalize(entity.name))]) {
          const r = find(id, spelling);
          const ids = r.kind === "match" ? [r.entityId] : r.kind === "ambiguous" ? r.entityIds : [];
          if (!ids.includes(entity.id)) problems.push(`${spelling} → ${JSON.stringify(r)} (${entity.id})`);
          // A canonical name points to exactly its own entity.
          if (spelling === entity.name && r.kind !== "match") problems.push(`${spelling} is ${r.kind}`);
        }
      }
      expect(problems).toEqual([]);
    });
  }
});

describe("aliases and colloquial forms", () => {
  it.each([
    ["countries", "Hollanti", "Alankomaat"], ["countries", "Englanti", "Iso-Britannia"],
    ["countries", "USA", "Yhdysvallat"], ["countries", "Valkovenäjä", "Valko-Venäjä"],
    ["countries", "Swazimaa", "Eswatini"], ["countries", "Germany", "Saksa"],
    ["countries", "Itavalta", "Itävalta"], ["countries", "uusiseelanti", "Uusi-Seelanti"],
    ["languages", "farsi", "persia"], ["languages", "ruotsin kieli", "ruotsi"],
    ["languages", "ruotsinkieli", "ruotsi"], ["languages", "suomen kieli", "suomi"],
    ["languages", "englannin kieli", "englanti"], ["languages", "kreikan kieli", "kreikka"],
    ["languages", "tsekki", "tšekki"], ["languages", "Mandariinikiina", "kiina"],
    ["elements", "Au", "kulta"], ["elements", "wolframi", "volframi"], ["elements", "gold", "kulta"],
  ])("%s: %s is %s", (dataset, input, expected) => {
    expect(nameOfMatch(dataset, input)).toBe(expected);
  });

  it("asks which one when two entities share a name", () => {
    const r = find("countries", "Korea");
    expect(r.kind).toBe("ambiguous");
    if (r.kind === "ambiguous") expect(names("countries", r.entityIds).sort()).toEqual(["Etelä-Korea", "Pohjois-Korea"]);
  });
});

describe("realistic typos", () => {
  const typos: Record<string, [string, string][]> = {
    countries: [
      ["Ruostsi", "Ruotsi"], ["Norjaa", "Norja"], ["Tanzka", "Tanska"], ["Saska", "Saksa"], ["Ranksa", "Ranska"],
      ["Espania", "Espanja"], ["Itaalia", "Italia"], ["Kreika", "Kreikka"], ["Portugli", "Portugali"],
      ["Sveitci", "Sveitsi"], ["Belgja", "Belgia"], ["Alankomat", "Alankomaat"], ["Puolla", "Puola"],
      ["Unkarri", "Unkari"], ["Romannia", "Romania"], ["Bulgariaa", "Bulgaria"], ["Kroatija", "Kroatia"],
      ["Slovaia", "Slovakia"], ["Ukraiina", "Ukraina"], ["Turki", "Turkki"], ["Kypross", "Kypros"],
      ["Japni", "Japani"], ["Kinna", "Kiina"], ["Brasila", "Brasilia"], ["Kanda", "Kanada"],
      ["Meksikko", "Meksiko"], ["Yhdysvalta", "Yhdysvallat"], ["Egybti", "Egypti"], ["Maroko", "Marokko"],
      ["Austraalia", "Australia"], ["Uusi Selanti", "Uusi-Seelanti"], ["Indonesiaa", "Indonesia"],
      ["Taimaa", "Thaimaa"], ["Kolumbiaa", "Kolumbia"], ["Venezuella", "Venezuela"],
      ["Filippiinnit", "Filippiinit"], ["Vietnami", "Vietnam"], ["Islati", "Islanti"], ["Irlant", "Irlanti"],
      ["Latviia", "Latvia"], ["Lietua", "Liettua"], ["Luksemburg", "Luxemburg"],
      ["Lichtenstein", "Liechtenstein"], ["Azerbaizan", "Azerbaidžan"], ["Argentinna", "Argentiina"],
      ["Norsunluurannikoo", "Norsunluurannikko"], ["Madakaskar", "Madagaskar"], ["Zimbabve", "Zimbabwe"],
    ],
    languages: [
      ["swahil", "swahili"], ["ruotzi", "ruotsi"], ["unkri", "unkari"], ["hollannti", "hollanti"],
      ["vietnan", "vietnam"], ["indoneesia", "indonesia"], ["japnai", "japani"], ["portugli", "portugali"],
    ],
    elements: [
      ["Alumiiini", "alumiini"], ["Elohpea", "elohopea"], ["Magnezium", "magnesium"], ["Tittaani", "titaani"],
      ["Uraanni", "uraani"], ["Plattina", "platina"], ["Koboltii", "koboltti"], ["Nikkelli", "nikkeli"],
    ],
  };
  const cases = Object.entries(typos).flatMap(([d, list]) => list.map(([i, e]) => [d, i, e] as const));

  it("covers at least fifty", () => expect(cases.length).toBeGreaterThanOrEqual(50));

  it.each(cases)("%s: %s suggests %s", (dataset, input, expected) => {
    const r = find(dataset, input);
    // A typo is never accepted silently: the player confirms it.
    expect(r.kind).toBe("suggest");
    if (r.kind === "suggest") expect(names(dataset, r.entityIds)).toEqual([expected]);
  });

  it("offers at most three equally close spellings", () => {
    for (const input of ["Irani", "Mala", "Gamia", "Nigeri"]) {
      const r = find("countries", input);
      if (r.kind === "suggest") expect(r.entityIds.length).toBeLessThanOrEqual(3);
    }
  });

  it("does not guess from three letters or from nonsense", () => {
    for (const input of ["Ira", "Kuu", "Xyzzyq", "asdfgh", "", "!!!"]) {
      expect(find("countries", input).kind).toBe("none");
    }
  });
});

describe("other datasets and left-out things", () => {
  it("says what a thing is when it belongs elsewhere", () => {
    const r = find("elements", "Tanska");
    expect(r).toMatchObject({ kind: "otherDataset", found: expect.arrayContaining([expect.objectContaining({ datasetId: "countries" })]) });
  });

  it("prefers the question's own dataset", () => {
    expect(nameOfMatch("languages", "Ranska")).toBe("ranska");
    expect(nameOfMatch("countries", "ranska")).toBe("Ranska");
  });

  it("does not turn an exact name from elsewhere into a near name here", () => {
    // "hopea" is one edit from "Hollanti"-like words but is an element.
    expect(find("countries", "Hopea").kind).toBe("otherDataset");
  });

  it("explains why something is not on the list", () => {
    expect(find("countries", "Palestiina")).toMatchObject({ kind: "excluded", name: "Palestiina" });
    expect(find("languages", "latina").kind).toBe("excluded");
  });
});

describe("presidents", () => {
  it("asks which George Bush is meant", () => {
    for (const input of ["George Bush", "Bush", "george bush"]) {
      const r = find("presidents", input);
      expect(r.kind).toBe("ambiguous");
      if (r.kind === "ambiguous") expect(names("presidents", r.entityIds).sort()).toEqual(["George H. W. Bush", "George W. Bush"]);
    }
    expect(nameOfMatch("presidents", "George W Bush")).toBe("George W. Bush");
    expect(nameOfMatch("presidents", "george h.w. bush")).toBe("George H. W. Bush");
  });
});
