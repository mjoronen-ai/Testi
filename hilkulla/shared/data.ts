/** Dataset and question schemas. Everything in data/ is validated against these at startup. */
import { z } from "./zod.ts";

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/i);

export const SourceSchema = z.object({
  name: z.string().min(2),
  url: z.url(),
  /** Date of the data itself (or its version), ISO yyyy, yyyy-mm or yyyy-mm-dd. */
  date: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/),
  /** When the script fetched it. */
  retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  license: z.string().min(2),
});

export const MetricSchema = z.object({
  id: slug,
  /** Appended to numbers: "km²", "ihmistä". Empty for years and ordinals. */
  unit: z.string(),
  /** Used after the number one, where Finnish needs another form. */
  unitSingular: z.string().optional(),
  scale: z.enum(["log", "linear"]),
  /** Relative half-width of the zone around a bar in which sources may disagree. */
  uncertainty: z.number().min(0).max(0.5),
  source: SourceSchema,
  definition: z.string().min(5),
  /** Show the definition under the question, because it changes what counts. */
  showDefinition: z.boolean().default(false),
  format: z.enum(["integer", "approx", "decimal", "year"]).default("integer"),
  /** Linear metrics: bars are multiples of this. */
  step: z.number().positive().optional(),
  /**
   * An automatic bar is rejected when an entity at least this well known is in the
   * uncertainty zone. Entities in the zone always get the benefit of the doubt.
   */
  zoneFamiliarity: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
});

const ValueSchema = z.union([z.number().finite(), z.array(z.number().finite()).min(1)]);

export const EntitySchema = z.object({
  id: slug,
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)),
  /** Further spellings from the sources. Accepted when written exactly, never suggested for a typo. */
  also: z.array(z.string().min(1)).optional(),
  familiarity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  values: z.record(z.string(), ValueSchema),
  /** Per-metric [low, high] when reputable sources or definitions disagree about this entity. */
  ranges: z.record(z.string(), z.tuple([z.number(), z.number()])).optional(),
});

export const DatasetSchema = z.object({
  id: slug,
  /** Plural, e.g. "Maat". */
  name: z.string().min(1),
  category: slug,
  /** "jokena" and "saarta": used in "Madeira löytyy pelistä vain jokena, nyt haetaan saarta." */
  noun: z.object({ as: z.string().min(1), wanted: z.string().min(1) }),
  /** Trailing words that carry no information: "ruotsin kieli", "Ararat-vuori". */
  genericWords: z.array(z.string()).default([]),
  metrics: z.array(MetricSchema).min(1),
  entities: z.array(EntitySchema).min(10),
  /** A series or a shared name: writing it lets the player choose among the members. */
  groups: z
    .array(
      z.object({ name: z.string().min(1), aliases: z.array(z.string()), members: z.array(slug).min(2), series: z.boolean().optional() }),
    )
    .default([]),
  /** Things people will reasonably try but which the dataset leaves out on purpose. */
  excluded: z
    .array(z.object({ name: z.string(), aliases: z.array(z.string()), reason: z.string() }))
    .default([]),
});

/** A question for the raise contest: the same words over five rising bars. */
export const RaiseSchema = z.object({
  id: slug,
  dataset: slug,
  metric: slug,
  direction: z.enum(["min", "max"]),
  bars: z.array(z.number()).length(5),
  text: z.string().includes("{raja}"),
});
export type RaiseQuestion = z.infer<typeof RaiseSchema>;

export const QuestionSchema = z.object({
  id: slug,
  dataset: slug,
  metric: slug,
  direction: z.enum(["min", "max"]),
  text: z.string().refine((t) => t.includes("{raja}"), "text must contain {raja}"),
  thresholds: z.union([z.literal("auto"), z.array(z.number()).min(1)]),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

export type Source = z.infer<typeof SourceSchema>;
export type Metric = z.infer<typeof MetricSchema>;
export type Entity = z.infer<typeof EntitySchema>;
export type Dataset = z.infer<typeof DatasetSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type Direction = Question["direction"];
export type Scale = Metric["scale"];
