/**
 * Which mountains, rivers and islands are in the game, by English Wikipedia title.
 * Grouped by how familiar they are to a Finnish player. No figures here.
 */
export interface Selection {
  /** Familiarity 3, 2 and 1. */
  well: string[];
  fairly: string[];
  obscure: string[];
  names?: Record<string, { name?: string; aliases?: string[] }>;
  /** Where the two sources differ a lot, which one measures what people mean. */
  trust?: Record<string, "wikidata" | "wikipedia">;
  /** Left out on purpose; the reason is told to a player who tries one. */
  excluded?: { name: string; aliases: string[]; reason: string }[];
  /** Titles for which only the smallest Wikidata figure counts; the others include water. */
  smallest?: string[];
  /** A name shared by several places; members are entity ids. */
  groups?: { name: string; aliases: string[]; members: string[] }[];
}

const range = (name: string, ...aliases: string[]) => ({ name, aliases, reason: "on vuoristo, ei yksittäinen vuori." });
const lake = (name: string, ...aliases: string[]) => ({ name, aliases, reason: "on järvi, ei joki." });
const cluster = (name: string, ...aliases: string[]) => ({ name, aliases, reason: "on saariryhmä, ei yksittäinen saari." });

export const MOUNTAINS: Selection = {
  well: [
    "Mount Everest", "K2", "Mount Kilimanjaro", "Mont Blanc", "Matterhorn", "Mount Fuji", "Mount Olympus",
    "Mount Ararat", "Mount Etna", "Mount Vesuvius", "Halti", "Kebnekaise", "Mount Elbrus", "Aconcagua", "Denali",
    "Table Mountain", "Saana", "Ylläs", "Levi, Finland", "Koli, Finland", "fi:Rukatunturi", "Pallastunturi",
    "fi:Pyhätunturi",
  ],
  fairly: [
    "Kangchenjunga", "Lhotse", "Makalu", "Annapurna", "Nanga Parbat", "Mount Kenya", "Teide", "Zugspitze",
    "Grossglockner", "Jungfrau", "Eiger", "Monte Rosa", "Triglav", "Galdhøpiggen", "Ben Nevis", "Hekla",
    "Popocatépetl", "Krakatoa", "Mauna Kea", "Mauna Loa", "Mount Kazbek", "Mount Rainier", "Mount St. Helens",
    "Mount Sinai", "Eyjafjallajökull",
  ],
  obscure: [
    "Cho Oyu", "Dhaulagiri", "Manaslu", "Mount Logan", "Pico de Orizaba", "Mount Damavand", "Mount Kinabalu",
    "Puncak Jaya", "Aoraki / Mount Cook", "Mount Kosciuszko", "Vinson Massif", "Chimborazo", "Cotopaxi",
    "Huascarán", "Mount Whitney", "Toubkal", "Musala", "Gerlachovský štít", "Moldoveanu Peak", "Mount Narodnaya",
    "Khan Tengri", "Ismoil Somoni Peak", "Jengish Chokusu", "Hvannadalshnjúkur", "Mount Pinatubo", "Snowdon",
    "Rysy", "Mulhacén", "Mount Meru (Tanzania)", "Mount Cameroon", "Ras Dashen", "Mount Erebus",
    "Ojos del Salado", "Mount Stanley",
  ],
  names: {
    "Mount Ararat": { aliases: ["Araratvuori"] },
    "Denali": { aliases: ["McKinley", "Mount McKinley", "McKinleyvuori"] },
    "Mount Fuji": { aliases: ["Fujivuori", "Fujisan"] },
    "Table Mountain": { name: "Pöytävuori", aliases: ["Table Mountain"] },
    "Mount Kilimanjaro": { aliases: ["Kilimandzaro"] },
    "Mount Vesuvius": { aliases: ["Vesuvius"] },
    "Mount Sinai": { aliases: ["Siinai", "Siinainvuori"] },
    "Aconcagua": { name: "Aconcagua" },
    "Halti": { aliases: ["Haltitunturi"] },
    "Monte Rosa": { name: "Monte Rosa" },
    "Ismoil Somoni Peak": { name: "Pik Ismoil Somoni", aliases: ["Ismoil Somoni", "Pik Kommunizma"] },
    "Jengish Chokusu": { aliases: ["Pik Pobedy", "Pobeda"] },
    "Ras Dashen": { aliases: ["Ras Dashen"] },
    "Saana": { aliases: ["Saanatunturi"] },
    "Ylläs": { aliases: ["Yllästunturi"] },
    "Levi, Finland": { name: "Levi", aliases: ["Levitunturi"] },
    "Koli, Finland": { name: "Koli", aliases: ["Ukko-Koli"] },
    "fi:Rukatunturi": { name: "Ruka", aliases: ["Rukatunturi"] },
    "Pallastunturi": { name: "Pallastunturi", aliases: ["Pallas", "Pallastunturit", "Taivaskero"] },
    "fi:Pyhätunturi": { name: "Pyhätunturi", aliases: ["Pyhä", "Noitatunturi"] },
  },
  excluded: [
    range("Alpit", "Alpit-vuoristo", "Alpin vuoristo"),
    range("Himalaja", "Himalajan vuoristo", "Himalaya", "Himalajavuoristo"),
    range("Andit", "Andien vuoristo", "Andes"),
    range("Kalliovuoret", "Rocky Mountains"),
    range("Kaukasus", "Kaukasus-vuoristo"),
    range("Ural", "Uralvuoristo", "Ural-vuoristo"),
    range("Pyreneet"),
    range("Atlas", "Atlasvuoristo"),
    range("Karpaatit"),
    range("Skandit", "Kölivuoristo", "Köli"),
    range("Apenniinit"),
  ],
};

export const RIVERS: Selection = {
  trust: {
    "Congo River": "wikidata", "Paraná River": "wikidata", "St. Lawrence River": "wikidata",
    "Mackenzie River": "wikidata", "Dalälven": "wikipedia",
  },
  well: [
    "Nile", "Amazon River", "Mississippi River", "Danube", "Volga", "Rhine", "Seine", "River Thames", "Yangtze",
    "Yellow River", "Ganges", "Neva", "Kemijoki", "Kymijoki", "Oulujoki", "Torne (Finnish and Swedish river)", "Vuoksi",
    "Tana (Finland–Norway)",
    "Kokemäenjoki", "Aurajoki", "Vantaanjoki", "Indus River", "Euphrates", "Tigris", "Jordan River",
    "Missouri River", "Elbe", "Po (river)", "Loire", "Daugava", "Vistula",
  ],
  fairly: [
    "Yenisei", "Ob", "Lena River", "Amur", "Congo River", "Mekong", "Niger River", "Zambezi", "Orinoco",
    "Murray River", "Colorado River", "Rio Grande", "Yukon River", "Dnieper", "Don (river)", "Rhône", "Oder",
    "Tagus", "Tiber", "Ural (river)", "Hudson River", "St. Lawrence River", "Brahmaputra River", "Paraná River",
    "Ivalojoki", "Muonionjoki", "Iijoki", "Glomma", "Ounasjoki", "Simojoki", "Kiiminkijoki", "Kalajoki (river)",
    "Pyhäjoki (river)",
  ],
  obscure: [
    "Mackenzie River", "Columbia River", "Ebro", "Dniester", "Neman", "Senegal River", "Limpopo River",
    "Orange River", "Salween River", "Irrawaddy River", "Syr Darya", "Amu Darya", "Pechora (river)",
    "Kama (river)", "Sava", "Drava", "Meuse", "Moselle", "Main (river)", "Garonne", "Douro", "Guadalquivir",
    "River Shannon", "River Severn", "Ohio River", "Arkansas River", "Magdalena River", "São Francisco River",
    "Madeira River", "Ucayali River", "Purus River", "Angara", "Irtysh", "Kolyma (river)", "Darling River",
    "Chao Phraya River", "Klarälven", "Göta älv", "Dalälven",
  ],
  names: {
    "Daugava": { aliases: ["Väinäjoki"] },
    "Torne (Finnish and Swedish river)": { aliases: ["Tornionjoki", "Tornio"] },
    "Amazon River": { aliases: ["Amazonas", "Amazon"] },
    "Nile": { aliases: ["Niili", "Niilinjoki"] },
    "Rhine": { aliases: ["Reini"] },
    "River Thames": { aliases: ["Thames", "Temsjoki"] },
    "Yangtze": { aliases: ["Jangtse", "Jangtsejoki", "Chang Jiang"] },
    "Yellow River": { aliases: ["Keltainenjoki", "Keltainen joki", "Huang He"] },
    "Danube": { aliases: ["Donau"] },
    "Vistula": { aliases: ["Veiksel", "Wisła"] },
    "Aurajoki": { aliases: ["Aura"] },
    "Vantaanjoki": { aliases: ["Vantaa"] },
    "Tana (Finland–Norway)": { name: "Teno", aliases: ["Tenojoki", "Tana", "Tanajoki"] },
    "Colorado River": { aliases: ["Colorado"] },
  },
  excluded: [
    lake("Saimaa"), lake("Päijänne"), lake("Näsijärvi"), lake("Inarijärvi", "Inari"), lake("Pielinen"),
    lake("Oulujärvi"), lake("Baikal", "Baikaljärvi"),
    { name: "Imatrankoski", aliases: ["Imatra"], reason: "on koski Vuoksessa, ei oma jokensa." },
  ],
};

export const ISLANDS: Selection = {
  smallest: ["Suomenlinna"],
  well: [
    "Greenland", "Madagascar", "Great Britain", "Ireland", "Iceland", "Cuba", "Jamaica", "Cyprus", "Crete",
    "Gotland", "Sicily", "Sardinia", "Corsica", "Mallorca", "Tenerife", "Rhodes", "Saaremaa", "Fasta Åland",
    "Sri Lanka", "Java", "Borneo", "Sumatra", "Honshu", "New Guinea", "Bali", "Madeira Island", "Malta (island)",
    "Gran Canaria", "Lanzarote", "Fuerteventura",
  ],
  fairly: [
    "Baffin Island", "Victoria Island", "Sulawesi", "South Island", "North Island", "Luzon",
    "Newfoundland (island)", "Mindanao", "Hokkaido", "Hispaniola", "Sakhalin", "Tasmania", "Kyushu",
    "Taiwan (island)", "Timor", "Hainan Island", "Vancouver Island", "Spitsbergen", "Puerto Rico", "Öland",
    "Hiiumaa", "Soisalo", "Funen", "Lesbos", "Easter Island", "Okinawa Island", "Isle of Man", "Long Island",
    "Hawaiʻi (island)", "Zealand", "Hailuoto", "Ibiza", "Kos", "Corfu", "Santorini", "Zakynthos", "Phuket Island",
    "Bornholm", "Suomenlinna",
  ],
  obscure: [
    "Ellesmere Island", "Banks Island", "Devon Island", "Alexander Island", "Severny Island", "Berkner Island",
    "Axel Heiberg Island", "Melville Island (Northwest Territories and Nunavut)", "Marajó", "New Britain",
    "Shikoku", "Halmahera", "Seram Island", "Flores", "Sumbawa", "Yuzhny Island", "Negros", "Samar", "Palawan",
    "Cape Breton Island", "Euboea", "Mauritius Island", "Trinidad", "Viti Levu", "Lombok", "Kimitoön",
    "Unguja",
  ],
  names: {
    "Cyprus": { aliases: ["Kyproksen saari"] },
    "Great Britain": { aliases: ["Britannia", "Iso-Britannian saari"] },
    "Fasta Åland": { name: "Manner-Ahvenanmaa", aliases: ["Fasta Åland", "Ahvenanmaa", "Åland"] },
    "Zealand": { name: "Sjælland", aliases: ["Själlanti", "Zealand"] },
    "Funen": { aliases: ["Fyn"] },
    "Taiwan (island)": { name: "Taiwan", aliases: ["Formosa"] },
    "Mauritius Island": { name: "Mauritius" },
    "Kimitoön": { name: "Kemiönsaari", aliases: ["Kimitoön"] },
    "North Island": { name: "Uuden-Seelannin Pohjoissaari", aliases: ["Pohjoissaari", "North Island"] },
    "South Island": { name: "Uuden-Seelannin Eteläsaari", aliases: ["Eteläsaari", "South Island"] },
    "Severny Island": { name: "Novaja Zemljan pohjoissaari", aliases: ["Pohjoissaari", "Severny"] },
    "Yuzhny Island": { name: "Novaja Zemljan eteläsaari", aliases: ["Eteläsaari", "Juzny"] },
    "Spitsbergen": { name: "Spitsbergen", aliases: ["Huippuvuoret", "Länsimaa"] },
    "Unguja": { aliases: ["Zanzibar", "Sansibar", "Zanzibarin saari"] },
    "Madeira Island": { name: "Madeira" },
    "Malta (island)": { name: "Malta" },
    "Corfu": { name: "Korfu", aliases: ["Corfu", "Kerkyra"] },
    "Santorini": { name: "Santorini", aliases: ["Thira", "Thíra"] },
    "Zakynthos": { name: "Zakynthos", aliases: ["Zákynthos"] },
    "Phuket Island": { name: "Phuket", aliases: ["Phuketin saari"] },
    "Rhodes": { aliases: ["Rodos"] },
    "Crete": { aliases: ["Kreetta"] },
  },
  excluded: [
    cluster("Kanariansaaret", "Kanarian saaret"), cluster("Baleaarit"), cluster("Azorit"), cluster("Färsaaret"),
    cluster("Galápagossaaret", "Galapagos"), cluster("Malediivit"), cluster("Seychellit"), cluster("Kykladit"),
    cluster("Japani"), cluster("Filippiinit"), cluster("Havaijisaaret"),
    { name: "Australia", aliases: [], reason: "lasketaan mantereeksi, ei saareksi." },
    { name: "Ahvenanmaan saaristo", aliases: ["Saaristomeri"], reason: "on saaristo, ei yksittäinen saari." },
  ],
};
