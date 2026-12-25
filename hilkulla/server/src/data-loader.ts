/** Reads data/ from disk and hands it to the pure validator. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createContent, type Content } from "../core/content.ts";
import { rootDir } from "./paths.ts";

export const dataDir = () => process.env.HILKULLA_DATA ?? path.join(rootDir(), "data");

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Tiedostoa ${file} ei voi lukea: ${(error as Error).message}`);
  }
}

export function loadContent(dir = dataDir()): Content {
  const datasetDir = path.join(dir, "datasets");
  const datasets = readdirSync(datasetDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((file) => ({ file, json: readJson(path.join(datasetDir, file)) }));
  // Tests pin the questions so that they know the right answers.
  const questions = process.env.HILKULLA_QUESTIONS ?? path.join(dir, "questions.json");
  const raises = process.env.HILKULLA_RAISES ?? path.join(dir, "raise.json");
  return createContent(datasets, readJson(questions), readJson(raises));
}
