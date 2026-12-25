/** Editorial judgement for the language dataset. Speaker numbers come from CLDR, never from here. */

/** Codes that are one language for the purposes of the game. */
export const MERGE: Record<string, string> = { nb: "no", nn: "no", tl: "fil", prs: "fa" };

export const NAME_OVERRIDES: Record<string, string> = { no: "norja", fil: "filipino" };

export const ALIASES: Record<string, string[]> = {
  zh: ["mandariinikiina", "mandariini", "mandarin"],
  yue: ["kantonin kiina", "kantoni"],
  fa: ["farsi", "dari"],
  nl: ["flaami"],
  es: ["kastilia"],
  et: ["eesti"],
  cy: ["kymri", "wales"],
  my: ["birma", "burman"],
  ro: ["moldova"],
  sw: ["suahili", "svahili"],
  pa: ["punjabi", "panjabi"],
  gu: ["gujarati"],
  bn: ["bangla", "bengali"],
  he: ["ivrit"],
  fil: ["tagalog"],
  no: ["bokmål", "nynorsk", "norjan bokmål", "norjan nynorsk"],
  th: ["thaimaa"],
  lo: ["laon"],
  ps: ["pashto"],
  ku: ["kurdin"],
  hr: ["kroaatti"],
  sr: ["serbokroatia"],
  mg: ["malagasi"],
  ms: ["malaiji", "malaysia"],
  id: ["bahasa indonesia"],
  ht: ["haitin kreoli", "kreoli"],
  // The only Sami language with enough speakers in the source.
  se: ["saame", "saamen kieli", "lappi"],
};

export const WELL_KNOWN = (
  "en zh hi es ar fr bn pt ru ur id de ja sw tr ko it th fa pl uk nl sv cs hu el da fi no et lv lt is he vi ro bg " +
  "sr hr sq"
).split(" ");

export const FAIRLY_KNOWN = (
  "pa mr te ta gu yue kn ml fil ha my am uz az ps kk so ne km lo zu xh af yo ig mg si sk sl bs mk ka hy mn ku ca " +
  "eu gl ga cy mt lb be tt ky tg tk ti om qu gn sm mi haw kl fo br co fy gd yi rm ug bo dz"
).split(" ");

export const EXCLUDED = [
  { name: "latina", aliases: ["latin"], reason: "puuttuu pelistä, koska sille ei ole puhujamäärää." },
  { name: "esperanto", aliases: [], reason: "puuttuu pelistä, koska sille ei ole puhujamäärää." },
  { name: "klingon", aliases: ["klingonin kieli"], reason: "puuttuu pelistä, koska sille ei ole puhujamäärää." },
  { name: "viittomakieli", aliases: ["suomalainen viittomakieli"], reason: "puuttuu pelistä, koska viittomakieliä ei ole aineistossa." },
  { name: "sanskrit", aliases: [], reason: "puuttuu pelistä, koska sille ei ole puhujamäärää." },
];
