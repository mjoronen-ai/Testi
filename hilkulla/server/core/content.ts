/** Validates datasets and questions and indexes them. Fails loudly, at startup. */
import { z } from "zod";
import { DatasetSchema, QuestionSchema, RaiseSchema, type Dataset, type Question, type RaiseQuestion } from "../../shared/data.ts";
import { buildIndex, type MatchIndex } from "./match.ts";
import { RAISE_FAMILIAR_AT_TOP } from "./raise.ts";
import { barCandidates, qualifiers } from "./threshold.ts";

export interface Content {
  datasets: ReadonlyMap<string, MatchIndex>;
  questions: readonly Question[];
  /** Without any, there is no raise contest. */
  raises?: readonly RaiseQuestion[];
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

function checkRaises(raises: RaiseQuestion[], datasets: Content["datasets"], problems: string[]) {
  for (const r of raises) {
    const where = `raise.json/${r.id}`;
    const data = datasets.get(r.dataset)?.dataset;
    const metric = data?.metrics.find((m) => m.id === r.metric);
    if (!data || !metric) {
      problems.push(`${where}: aineistoa tai mittaria ${r.dataset}.${r.metric} ei ole`);
      continue;
    }
    const rising = r.direction === "min" ? (a: number, b: number) => b > a : (a: number, b: number) => b < a;
    if (!r.bars.every((bar, i) => i === 0 || rising(r.bars[i - 1]!, bar))) problems.push(`${where}: rimat eivät kiristy`);
    const top = qualifiers(data, metric, r.direction, r.bars.at(-1)!).filter((x) => x.entity.familiarity === 3).length;
    if (top < RAISE_FAMILIAR_AT_TOP) problems.push(`${where}: ylimmän riman yli on vain ${top} tuttua vastausta`);
  }
}

export function createContent(rawDatasets: { file: string; json: unknown }[], rawQuestions: unknown, rawRaises: unknown = []): Content {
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

  const parsedRaises = z.array(RaiseSchema).safeParse(rawRaises);
  if (!parsedRaises.success) problems.push(...describe("raise.json", parsedRaises.error));
  const raises = parsedRaises.success ? parsedRaises.data : [];
  checkRaises(raises, datasets, problems);

  if (problems.length) throw new ContentError(problems);
  return { datasets, questions, raises };
}
