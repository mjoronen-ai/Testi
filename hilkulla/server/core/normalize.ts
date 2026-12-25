/** Text normalisation for answer recognition. */

/** NFKC, lower case, punctuation to spaces, single spaces. Diacritics are kept. */
export function normalize(input: string): string {
  return input
    .normalize("NFKC")
    .toLocaleLowerCase("fi")
    .replace(/&/g, " ja ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

const SPECIAL: Record<string, string> = {
  ø: "o", æ: "ae", œ: "oe", đ: "d", ð: "d", þ: "th", ł: "l", ß: "ss", ħ: "h", ı: "i",
};

/** Drop diacritics, so that "Tsekki" finds Tšekki and "Ita-Timor" finds Itä-Timor. */
export function fold(normalized: string): string {
  return normalized
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[øæœđðþłßħı]/g, (c) => SPECIAL[c] ?? c)
    .normalize("NFC");
}

/** Comparison key: spaces carry no meaning ("Uusi Seelanti" = "Uusi-Seelanti" = "uusiseelanti"). */
export const compact = (normalized: string): string => normalized.replace(/ /g, "");

export const strictKey = (input: string): string => compact(normalize(input));
export const foldedKey = (input: string): string => fold(strictKey(input));
