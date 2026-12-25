/**
 * What a Finnish player is likely to type. Every answer must either be found (directly or as a
 * choice) or get an explanation: why it does not count, or which other list it is on.
 * A guess at the spelling is not enough for a correctly written name.
 */
import { describe, expect, it } from "vitest";
import { recognize, type Recognition } from "../../server/core/match.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const content = loadContent();
const all = [...content.datasets.values()];

function find(dataset: string, input: string): Recognition {
  const own = content.datasets.get(dataset)!;
  return recognize(input, own, all.filter((d) => d !== own));
}

const nameOf = (dataset: string, id: string) =>
  content.datasets.get(dataset)!.dataset.entities.find((e) => e.id === id)!.name;

function answer(dataset: string, input: string): string {
  const r = find(dataset, input);
  switch (r.kind) {
    case "match": return nameOf(dataset, r.entityId);
    case "ambiguous": return r.entityIds.map((id) => nameOf(dataset, id)).join(" / ");
    case "excluded": return `${r.name}: ${r.reason}`;
    default: return r.kind;
  }
}

describe("the answers that used to be turned away", () => {
  const found: [dataset: string, inputs: string, name: string][] = [
    ["mountains", "Everest, Mt Everest, Mt. Everest", "Mount Everest"],
    ["mountains", "Levi", "Levi"],
    ["mountains", "Koli", "Koli"],
    ["mountains", "Ruka", "Ruka"],
    ["mountains", "Pallastunturi", "Pallastunturi"],
    ["mountains", "Pyhätunturi", "Pyhätunturi"],
    ["islands", "Madeira", "Madeira"],
    ["islands", "Malta", "Malta"],
    ["islands", "Sansibar, Zanzibar", "Unguja"],
    ["rivers", "Teno, Tenojoki", "Teno"],
    ["rivers", "Colorado, Coloradojoki", "Coloradojoki"],
    ["rivers", "Ounasjoki", "Ounasjoki"],
    ["rivers", "Simojoki", "Simojoki"],
    ["rivers", "Kiiminkijoki", "Kiiminkijoki"],
    ["rivers", "Kalajoki", "Kalajoki"],
    ["rivers", "Pyhäjoki", "Pyhäjoki"],
    ["municipalities", "Hesa", "Helsinki"],
    ["municipalities", "Maarianhamina, Mariehamn", "Maarianhamina"],
    ["films", "Endgame", "Avengers: Endgame"],
    ["films", "Infinity War", "Avengers: Infinity War"],
    ["films", "Force Awakens", "Star Wars: The Force Awakens"],
    ["films", "Minecraft", "Minecraft-elokuva"],
    ["countries", "Birma", "Myanmar"],
    ["countries", "Holland, Hollanti", "Alankomaat"],
  ];
  for (const [dataset, inputs, name] of found) {
    for (const input of inputs.split(", ")) {
      it(`${dataset}: ${input} is ${name}`, () => expect(answer(dataset, input)).toBe(name));
    }
  }

  it("finds the islands people go to", () => {
    for (const name of [
      "Gran Canaria", "Lanzarote", "Fuerteventura", "Ibiza", "Kos", "Korfu", "Santorini", "Zakynthos", "Phuket",
      "Bornholm", "Suomenlinna",
    ]) expect(answer("islands", name), name).toBe(name);
  });

  it("asks which film when two share a name or a series is named", () => {
    expect(answer("films", "Lion King")).toContain("Leijonakuningas (1994)");
    for (const [input, parts] of [["Harry Potter", 8], ["Hobitti", 3], ["Taru sormusten herrasta", 3], ["LOTR", 3], ["Lord of the Rings", 3]] as const) {
      const r = find("films", input);
      expect(r, input).toMatchObject({ kind: "ambiguous", series: true });
      if (r.kind === "ambiguous") expect(r.entityIds, input).toHaveLength(parts);
    }
    // A full title still goes straight through.
    expect(answer("films", "Harry Potter ja viisasten kivi")).toBe("Harry Potter ja viisasten kivi");
  });

  it("explains why something does not count", () => {
    const explained: [string, string, RegExp][] = [
      ["mountains", "Alpit", /vuoristo, ei yksittäinen vuori/],
      ["mountains", "Himalaja", /vuoristo, ei yksittäinen vuori/],
      ["countries", "Skotlanti", /osa Isoa-Britanniaa/],
      ["countries", "Dubai", /on kaupunki/],
      ["elements", "teräs", /seos, ei alkuaine/],
      ["elements", "pronssi", /seos, ei alkuaine/],
      ["elements", "messinki", /seos, ei alkuaine/],
      ["elements", "vesi", /yhdiste, ei alkuaine/],
      ["municipalities", "Karjaa", /2009.*Raasepori/],
      ["municipalities", "Kuusankoski", /2009.*Kouvola/],
      ["municipalities", "Anjalankoski", /2009.*Kouvola/],
    ];
    for (const [dataset, input, reason] of explained) expect(answer(dataset, input), input).toMatch(reason);
  });
});

/** Thirty answers per dataset that a Finn would be likely to give. */
const LIKELY: Record<string, string> = {
  countries:
    "Suomi, Ruotsi, Norja, Tanska, Viro, Venäjä, Saksa, Ranska, Espanja, Italia, Kreikka, Puola, Englanti, Irlanti, " +
    "Islanti, Sveitsi, Itävalta, Hollanti, Portugali, Turkki, Kiina, Japani, Intia, Thaimaa, Australia, Kanada, " +
    "USA, Brasilia, Egypti, Etelä-Afrikka",
  languages:
    "suomi, ruotsi, englanti, venäjä, saksa, ranska, espanja, italia, portugali, kiina, mandariinikiina, japani, " +
    "korea, arabia, hindi, bengali, viro, norja, tanska, puola, turkki, kreikka, heprea, swahili, saame, unkari, " +
    "hollanti, thai, vietnam, latina",
  elements:
    "vety, helium, happi, hiili, typpi, rauta, kulta, hopea, kupari, alumiini, natrium, kalium, kalsium, magnesium, " +
    "rikki, fosfori, kloori, neon, argon, uraani, plutonium, elohopea, lyijy, tina, sinkki, nikkeli, platina, " +
    "litium, pii, radon",
  presidents:
    "Washington, Lincoln, Kennedy, Obama, Trump, Biden, Bush, Clinton, Reagan, Nixon, Carter, Ford, Roosevelt, " +
    "Truman, Eisenhower, Johnson, Jefferson, Adams, Wilson, Hoover, Grant, Monroe, Madison, Jackson, George Washington, " +
    "Barack Obama, Donald Trump, John F. Kennedy, Kamala Harris, Hillary Clinton",
  films:
    "Titanic, Avatar, Frozen, Leijonakuningas, Jurassic Park, Star Wars, Harry Potter, Taru sormusten herrasta, " +
    "Shrek, Toy Story, Nemoa etsimässä, Avengers, Endgame, Joker, Barbie, Oppenheimer, Matrix, Kummisetä, " +
    "Yksin kotona, Forrest Gump, Inception, Frozen 2, Spider-Man, Minecraft, Autot, Ihmeperhe, Gladiator, Top Gun, " +
    "Inside Out, Hobitti",
  mountains:
    "Mount Everest, K2, Kilimanjaro, Mont Blanc, Matterhorn, Fuji, Olympos, Ararat, Etna, Vesuvius, Halti, " +
    "Kebnekaise, Elbrus, Aconcagua, Denali, Pöytävuori, Saana, Ylläs, Levi, Koli, Ruka, Pallas, Pyhä, Kilimandzaro, " +
    "McKinley, Teide, Hekla, Galdhøpiggen, Alpit, Himalaja",
  rivers:
    "Niili, Amazon, Mississippi, Tonava, Volga, Rein, Seine, Thames, Jangtse, Keltainenjoki, Ganges, Neva, Kemijoki, " +
    "Kymijoki, Oulujoki, Tornionjoki, Vuoksi, Kokemäenjoki, Aurajoki, Vantaanjoki, Indus, Eufrat, Tigris, Jordan, " +
    "Missouri, Elbe, Teno, Iijoki, Ounasjoki, Saimaa",
  islands:
    "Grönlanti, Madagaskar, Iso-Britannia, Irlanti, Islanti, Kuuba, Kreeta, Kypros, Gotlanti, Sisilia, Sardinia, " +
    "Korsika, Mallorca, Teneriffa, Rodos, Saarenmaa, Ahvenanmaa, Sri Lanka, Borneo, Bali, Malta, Madeira, " +
    "Gran Canaria, Ibiza, Kos, Santorini, Korfu, Phuket, Havaiji, Australia",
  municipalities:
    "Helsinki, Espoo, Tampere, Vantaa, Oulu, Turku, Jyväskylä, Lahti, Kuopio, Pori, Kouvola, Joensuu, " +
    "Lappeenranta, Hämeenlinna, Vaasa, Seinäjoki, Rovaniemi, Mikkeli, Kotka, Salo, Porvoo, Kokkola, Rauma, Kajaani, " +
    "Inari, Utsjoki, Enontekiö, Hanko, Hesa, Karjaa",
  "eu-members":
    "Suomi, Ruotsi, Tanska, Viro, Latvia, Liettua, Puola, Saksa, Ranska, Espanja, Italia, Kreikka, Irlanti, Hollanti, " +
    "Belgia, Luxemburg, Itävalta, Portugali, Unkari, Tsekki, Slovakia, Slovenia, Kroatia, Romania, Bulgaria, Kypros, " +
    "Malta, Norja, Englanti, Sveitsi",
  "olympic-cities":
    "Helsinki, Tukholma, Ateena, Pariisi, Lontoo, Berliini, Rooma, Tokio, Moskova, Los Angeles, Barcelona, Atlanta, " +
    "Sydney, Peking, Rio de Janeiro, München, Montreal, Melbourne, Soul, Meksiko, Amsterdam, Antwerpen, St. Louis, " +
    "Brisbane, Oslo, Sotši, Lillehammer, Madrid, New York, Hesa",
};

describe("thirty likely answers in every dataset", () => {
  for (const { dataset } of all) {
    it(`${dataset.id}: each is found or explained`, () => {
      const list = LIKELY[dataset.id]!.split(", ");
      expect(list.length).toBeGreaterThanOrEqual(30);
      const bad = list
        .map((input) => [input, find(dataset.id, input)] as const)
        .filter(([, r]) => r.kind === "none" || r.kind === "suggest")
        .map(([input, r]) => `${input}: ${r.kind}`);
      expect(bad).toEqual([]);
    });
  }
});
