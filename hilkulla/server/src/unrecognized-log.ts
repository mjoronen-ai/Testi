/** Collects spellings nobody recognised, so that aliases can be added later. No names are stored. */
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export type LogLine = (fields: string[]) => void;

export function fileLog(file: string): LogLine {
  let ready: Promise<unknown> | undefined;
  return (fields) => {
    ready ??= mkdir(path.dirname(file), { recursive: true });
    const line = [new Date().toISOString(), ...fields.map((f) => f.replace(/[\t\r\n]+/g, " "))].join("\t");
    ready.then(() => appendFile(file, `${line}\n`)).catch((error) => console.warn(`Lokiin ei voi kirjoittaa: ${error.message}`));
  };
}
