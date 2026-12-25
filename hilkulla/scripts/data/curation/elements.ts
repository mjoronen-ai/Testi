/** Finnish element names in order of atomic number. Names only; numbers come from the source. */
export const FINNISH_NAMES = (
  "vety helium litium beryllium boori hiili typpi happi fluori neon natrium magnesium alumiini pii fosfori rikki " +
  "kloori argon kalium kalsium skandium titaani vanadiini kromi mangaani rauta koboltti nikkeli kupari sinkki " +
  "gallium germanium arseeni seleeni bromi krypton rubidium strontium yttrium zirkonium niobium molybdeeni " +
  "teknetium rutenium rodium palladium hopea kadmium indium tina antimoni telluuri jodi ksenon cesium barium " +
  "lantaani cerium praseodyymi neodyymi prometium samarium europium gadolinium terbium dysprosium holmium erbium " +
  "tulium ytterbium lutetium hafnium tantaali volframi renium osmium iridium platina kulta elohopea tallium lyijy " +
  "vismutti polonium astatiini radon frankium radium aktinium torium protaktinium uraani neptunium plutonium " +
  "amerikium curium berkelium kalifornium einsteinium fermium mendelevium nobelium lawrencium rutherfordium " +
  "dubnium seaborgium bohrium hassium meitnerium darmstadtium röntgenium kopernikium nihonium flerovium " +
  "moscovium livermorium tennessiini oganesson"
).split(" ");

export const ALIASES: Record<string, string[]> = {
  He: ["heelium"],
  B: ["bor"],
  Si: ["silikoni", "silicium"],
  S: ["sulfuri"],
  V: ["vanadium"],
  Zn: ["zinkki"],
  As: ["arsenikki", "arsenikum"],
  Kr: ["kryptoni"],
  Mo: ["molybdeenum", "molybden"],
  Te: ["telluurium"],
  I: ["iodi", "ioodi", "jood"],
  Xe: ["xenon"],
  W: ["wolframi", "tungsten"],
  Hg: ["kvikksilveri", "merkurius"],
  Bi: ["vismuth"],
  Na: ["sodium"],
  K: ["potassium"],
  Al: ["alumiinium"],
  U: ["uranium"],
};

export const WELL_KNOWN = (
  "H He Li C N O F Ne Na Mg Al Si P S Cl Ar K Ca Ti Cr Fe Co Ni Cu Zn As Br Ag Sn I Xe Pt Au Hg Pb U Pu Ra"
).split(" ");

export const FAIRLY_KNOWN = (
  "Be B Sc V Mn Ga Ge Se Kr Rb Sr Zr Pd Cd In Sb Te Cs Ba W Bi Po Rn Th Ir Os Mo Nd Am Es"
).split(" ");

const alloy = (name: string, ...aliases: string[]) => ({ name, aliases, reason: "on seos, ei alkuaine." });
const compound = (name: string, ...aliases: string[]) => ({ name, aliases, reason: "on yhdiste, ei alkuaine." });

/** Things people offer as elements. */
export const NOT_ELEMENTS = [
  alloy("teräs", "ruostumaton teräs"), alloy("pronssi"), alloy("messinki"), alloy("amalgaami"), alloy("valkokulta"),
  compound("vesi"), compound("suola", "ruokasuola"), compound("hiilidioksidi"), compound("häkä", "hiilimonoksidi"),
  compound("ammoniakki"), compound("kvartsi", "hiekka"), compound("ruoste"), compound("kalkki"), compound("sokeri"),
  compound("alkoholi", "etanoli"), compound("metaani"),
  { name: "ilma", aliases: [], reason: "on kaasuseos, ei alkuaine." },
  { name: "lasi", aliases: [], reason: "on seos, ei alkuaine." },
  { name: "muovi", aliases: [], reason: "on yhdisteitä, ei alkuaine." },
  { name: "timantti", aliases: ["grafiitti"], reason: "on hiilen muoto, ei oma alkuaineensa." },
  { name: "otsoni", aliases: [], reason: "on hapen muoto, ei oma alkuaineensa." },
];
