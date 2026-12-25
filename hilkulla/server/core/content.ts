/** Validates datasets and questions and indexes them. Fails loudly, at startup. */
import { z } from "zod";
import { DatasetSchema, QuestionSchema, type Dataset, type Question } from "../../shared/data.ts";
import { buildIndex, type MatchIndex } from "./match.ts";
import { barCandidates, qualifiers } from "./threshold.ts";

export interface Content {
  datasets: ReadonlyMap<string, MatchIndex>;
  questions: readonly Question[];
}

export class ContentError extends Error {
  constructor(problems: string[]) {
    super(`Aineistoissa on virheitä (${problems.length}):\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ContentError";
  }
}

const describe = (where: string, error: z.ZodError) =>
  error.issues.slice(0, 5).map((i) => `${where}: ${i.path.join(".") || "(juuri)"}: ${i.message}`);

function checkDataset(data: Dataset, problems: string[]) {
  const ids = new Set<string>();
  const metrics = new Set(data.metrics.map((m) => m.id));
  for (const entity of data.entities) {
    const where = `${data.id}/${entity.id}`;
    if (ids.has(entity.id)) problems.push(`${where}: tunniste on kahdesti`);
    ids.add(entity.id);
    for (const key of Object.keys(entity.values)) {
      if (!metrics.has(key)) problems.push(`${where}: tuntematon mittari "${key}"`);
    }
    for (const [key, [lo, hi]] of Object.entries(entity.ranges ?? {})) {
      if (!metrics.has(key) || lo > hi) problems.push(`${where}: virheellinen vaihteluväli "${key}"`);
    }
  }
  for (const group of data.groups) {
    const unknown = group.members.filter((id) => !ids.has(id));
    if (unknown.length) problems.push(`${data.id}/${group.name}: ryhmässä on tuntemattomia kohteita ${unknown.join(", ")}`);
  }
  for (const metric of data.metrics) {
    if (metric.scale === "log" && data.entities.some((e) => [e.values[metric.id] ?? []].flat().some((v) => v < 0))) {
      problems.push(`${data.id}: logaritmisella mittarilla "${metric.id}" on negatiivinen arvo`);
    }
  }
}

export function createContent(rawDatasets: { file: string; json: unknown }[], rawQuestions: unknown): Content {
  const problems: string[] = [];
  const datasets = new Map<string, MatchIndex>();

  for (const { file, json } of rawDatasets) {
    const parsed = DatasetSchema.safeParse(json);
    if (!parsed.success) {
      problems.push(...describe(file, parsed.error));
      continue;
    }
    if (datasets.has(parsed.data.id)) problems.push(`${file}: aineisto "${parsed.data.id}" on jo olemassa`);
    checkDataset(parsed.data, problems);
    datasets.set(parsed.data.id, buildIndex(parsed.data));
  }

  const parsedQuestions = z.array(QuestionSchema).min(1).safeParse(rawQuestions);
  if (!parsedQuestions.success) problems.push(...describe("questions.json", parsedQuestions.error));
  const questions = parsedQuestions.success ? parsedQuestions.data : [];

  const seen = new Set<string>();
  for (const q of questions) {
    const where = `questions.json/${q.id}`;
    if (seen.has(q.id)) problems.push(`${where}: tunniste on kahdesti`);
    seen.add(q.id);
    const data = datasets.get(q.dataset)?.dataset;
    const metric = data?.metrics.find((m) => m.id === q.metric);
    if (!data || !metric) {
      problems.push(`${where}: aineistoa tai mittaria ${q.dataset}.${q.metric} ei ole`);
      continue;
    }
    if (q.thresholds === "auto") {
      if (barCandidates(data, q).length === 0) problems.push(`${where}: yhtään kelvollista rajaa ei löydy`);
    } else {
      for (const bar of q.thresholds) {
        const n = qualifiers(data, metric, q.direction, bar).length;
        if (n < 3 || n === data.entities.length) problems.push(`${where}: rajalla ${bar} on ${n} kelvollista vastausta`);
      }
    }
  }

  if (problems.length) throw new ContentError(problems);
  return { datasets, questions };
}
