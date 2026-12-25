/** Raw wikitext from English Wikipedia, fetched slowly and cached. */
import { download, slugify } from "./lib.ts";

/** Wikipedia limits anonymous clients, so never hurry. */
const PAUSE_MS = 6000;

export async function article(title: string, section?: number): Promise<string> {
  const url =
    `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(title.replaceAll(" ", "_"))}&action=raw` +
    (section === undefined ? "" : `&section=${section}`);
  return download(url, `wp-${slugify(title)}${section === undefined ? "" : `-${section}`}.txt`, undefined, PAUSE_MS);
}

export const stripComments = (text: string) => text.replace(/<!--[\s\S]*?-->/g, "");

/** Infobox text without references and spacing templates. */
export const plainWikitext = (text: string) =>
  stripComments(text)
    .replace(/<ref[^>]*\/>/g, "")
    .replace(/<ref[\s\S]*?<\/ref>/g, "")
    .replace(/&nbsp;|\{\{nbsp\}\}/g, " ");

const UNITS: Record<string, number> = {
  m: 1, km: 1000, mi: 1609.344, ft: 0.3048, km2: 1e6, "km²": 1e6, sqmi: 2_589_988, mi2: 2_589_988,
};

/** One measurement from an infobox, in metres or square metres. Null if it is not plainly given. */
export function infoboxMeasure(text: string, fields: string[]): number | null {
  const plain = plainWikitext(text);
  for (const field of fields) {
    const line = new RegExp(`^\\s*\\|\\s*${field}\\s*=[ \\t]*(\\S.*)$`, "m").exec(plain)?.[1];
    if (!line) continue;
    const suffix = /_(m|ft|km2|sqmi)$/.exec(field)?.[1];
    const found = suffix
      ? /^([\d,.]+)/.exec(line)
      : (/\{\{(?:convert|cvt)\|([\d,.]+)\|(km2|km²|sqmi|mi2|km|mi|m|ft)\b/i.exec(line) ??
        /^(?:approximately |about |c\. ?|~)?([\d,.]+) ?(km2|km²|sq ?mi|km|mi|m|ft)\b/i.exec(line));
    const unit = suffix ?? found?.[2]?.toLowerCase().replace(" ", "");
    const number = Number(found?.[1]?.replaceAll(",", ""));
    if (unit && number > 0 && UNITS[unit]) return number * UNITS[unit];
  }
  return null;
}
