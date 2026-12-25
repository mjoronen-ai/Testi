/**
 * Editorial judgement for the country dataset: spellings and how well known a country is.
 * No measured numbers belong here; they are fetched by the build script.
 */

/** Names used in the game where CLDR's choice is not the one people expect. */
export const NAME_OVERRIDES: Record<string, string> = {
  COG: "Kongo-Brazzaville",
  MMR: "Myanmar",
};

export const ALIASES: Record<string, string[]> = {
  NLD: ["Hollanti", "Holland", "Holanti"],
  GBR: ["Britannia", "Englanti", "Yhdistynyt kuningaskunta", "Yhdistyneet kuningaskunnat", "UK"],
  USA: ["USA", "Amerikka", "Amerikan yhdysvallat", "US", "Jenkit"],
  BLR: ["Valkovenäjä"],
  ARE: ["Arabiemiraatit", "Yhdistyneet arabiemiirikunnat", "Emiraatit", "Arabiemirikunnat"],
  CZE: ["Tšekinmaa", "Tšekin tasavalta"],
  CIV: ["Côte d'Ivoire"],
  COD: ["Kongo", "Kongo-Kinshasa", "Kongon demokraattinen tasavalta", "Zaire"],
  COG: ["Kongo", "Kongon tasavalta"],
  PRK: ["Korea"],
  KOR: ["Korea"],
  SWZ: ["Swazimaa", "Eswatini"],
  MMR: ["Burma", "Birma"],
  MKD: ["Makedonia"],
  TLS: ["Timor-Leste"],
  CPV: ["Cabo Verde"],
  VAT: ["Vatikaanivaltio", "Pyhä istuin"],
  IRN: ["Persia"],
  THA: ["Siam"],
  LKA: ["Ceylon"],
  BIH: ["Bosnia", "Bosnia-Hertsegovina"],
  CAF: ["Keski-Afrikka"],
  PNG: ["Papua"],
  SAU: ["Saudiarabia"],
  CHE: ["Helvetia"],
  BHS: ["Bahamasaaret"],
  VCT: ["Saint Vincent"],
  KNA: ["Saint Kitts"],
  LCA: ["Pyhä Lucia"],
  TTO: ["Trinidad"],
  ATG: ["Antigua"],
  STP: ["Sao Tome"],
  DOM: ["Dominikaaninen"],
  EST: ["Eesti"],
};

/** Further official short names, each of which counts for the letters question. */
export const ALSO_OFFICIALLY: Record<string, string[]> = {
  GBR: ["Yhdistynyt kuningaskunta"],
  ARE: ["Arabiemiraatit"],
  BHS: ["Bahamasaaret"],
  COG: ["Kongon tasavalta"],
};

export const WELL_KNOWN = (
  "FIN SWE NOR DNK ISL EST LVA LTU RUS DEU FRA GBR IRL ESP PRT ITA GRC NLD BEL CHE AUT POL CZE HUN HRV BGR ROU " +
  "UKR BLR TUR USA CAN MEX BRA ARG CHL COL PER CUB JAM CHN JPN KOR PRK IND THA VNM IDN PHL AUS NZL EGY MAR TUN " +
  "ZAF KEN NGA ETH SAU ARE ISR IRN IRQ AFG PAK SYR QAT SRB SVN SVK ALB MLT CYP LUX MCO VAT"
).split(" ");

export const OBSCURE = (
  "ATG BDI BEN BFA BLZ BRB BTN BRN CAF COM CPV DMA DJI ERI FSM GAB GNB GNQ GRD GUY KIR KNA LCA LSO MHL MRT MUS " +
  "MWI NRU PLW SLB STP SUR SWZ SYC TGO TLS TON TTO TUV VCT VUT WSM SLE LBR GIN NER TCD KGZ TJK TKM BWA GMB"
).split(" ");

/** Land neighbours that are part of the country itself and never count. */
export const INTERNAL_NEIGHBOURS = ["HKG", "MAC"];

/** Where the listed borders are wrong or depend on how overseas regions are counted. */
export const BORDER_OVERRIDES: Record<string, { value: number; range: [number, number] }> = {
  FRA: { value: 8, range: [8, 11] },
  LKA: { value: 0, range: [0, 1] },
};

/** Wikidata items where the country code sits on another item than the everyday names. */
export const WIKIDATA_ITEMS: Record<string, string> = { NLD: "Q55" };

const NOT_A_STATE = "ei ole itsenäinen valtio.";

/** Why a territory the source knows is not in the game. Keyed by ISO code. */
export const TERRITORY_REASONS: Record<string, string> = {
  GRL: "kuuluu Tanskaan, joten se ei ole itsenäinen maa.",
  FRO: "kuuluu Tanskaan, joten se ei ole itsenäinen maa.",
  ALA: "kuuluu Suomeen, joten se ei ole itsenäinen maa.",
  HKG: "on Kiinan erityishallintoalue, ei itsenäinen maa.",
  MAC: "on Kiinan erityishallintoalue, ei itsenäinen maa.",
  PRI: "on Yhdysvaltain alue, ei itsenäinen maa.",
  ESH: "ei ole yleisesti tunnustettu itsenäiseksi.",
  UNK: "ei ole YK:n jäsen, joten se ei ole mukana.",
  ATA: "on maanosa, ei maa.",
};
export const DEFAULT_REASON = NOT_A_STATE;

/** Names people try that are not countries at all. */
export const NOT_COUNTRIES: { name: string; aliases: string[]; reason: string }[] = [
  { name: "Skotlanti", aliases: ["Scotland"], reason: "on osa Isoa-Britanniaa." },
  { name: "Wales", aliases: [], reason: "on osa Isoa-Britanniaa." },
  { name: "Pohjois-Irlanti", aliases: [], reason: "on osa Isoa-Britanniaa." },
  { name: "Dubai", aliases: [], reason: "on kaupunki Arabiemiirikunnissa." },
  { name: "Abu Dhabi", aliases: [], reason: "on Arabiemiirikuntien pääkaupunki." },
  { name: "Havaiji", aliases: ["Hawaii"], reason: "on Yhdysvaltain osavaltio." },
  { name: "Alaska", aliases: [], reason: "on Yhdysvaltain osavaltio." },
  { name: "Kalifornia", aliases: ["California"], reason: "on Yhdysvaltain osavaltio." },
  { name: "Texas", aliases: ["Teksas"], reason: "on Yhdysvaltain osavaltio." },
  { name: "Tiibet", aliases: ["Tibet"], reason: "kuuluu Kiinaan." },
  { name: "Katalonia", aliases: [], reason: "on Espanjan itsehallintoalue." },
  { name: "Siperia", aliases: [], reason: "on alue Venäjällä." },
  { name: "Afrikka", aliases: [], reason: "on maanosa, ei maa." },
  { name: "Eurooppa", aliases: [], reason: "on maanosa, ei maa." },
  { name: "Aasia", aliases: [], reason: "on maanosa, ei maa." },
  { name: "Skandinavia", aliases: [], reason: "on alue, ei maa." },
  { name: "Neuvostoliitto", aliases: [], reason: "ei ole enää olemassa." },
  { name: "Jugoslavia", aliases: [], reason: "ei ole enää olemassa." },
  { name: "Tšekkoslovakia", aliases: [], reason: "ei ole enää olemassa." },
];
