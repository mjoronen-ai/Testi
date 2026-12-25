/** Something everybody knows that is about as big as a difference: "noin yksi Qatar". */
import type { Content } from "./content.ts";
import { valuesOf } from "./threshold.ts";

/** How far the familiar thing may be from the difference. */
const TOLERANCE = 0.12;

/**
 * Which quantity the difference of a metric is, and which metrics have things to compare it
 * with. Years, degrees and counts have nothing sensible to stand next to.
 */
const QUANTITY: Record<string, string> = {
  area: "area",
  population: "population",
  speakers: "population",
  length: "length",
  elevation: "elevation",
  gross: "gross",
};

const cache = new WeakMap<Content, Map<string, { name: string; value: number }[]>>();

function familiar(content: Content, metricId: string) {
  let byMetric = cache.get(content);
  if (!byMetric) cache.set(content, (byMetric = new Map()));
  let list = byMetric.get(metricId);
  if (!list) {
    // Countries first: they are the most natural yardstick when two things tie.
    const datasets = [...content.datasets.values()].map((d) => d.dataset)
      .sort((a, b) => Number(b.id === "countries") - Number(a.id === "countries"));
    list = datasets.flatMap((dataset) =>
      dataset.metrics.some((m) => m.id === metricId)
        ? dataset.entities.filter((e) => e.familiarity === 3)
            .flatMap((e) => valuesOf(e, metricId).map((value) => ({ name: e.name, value })))
        : [],
    );
    byMetric.set(metricId, list);
  }
  return list;
}

/** `answer` is left out: an answer is not compared with itself. */
export function comparison(content: Content, metricId: string, difference: number, answer: string): string | null {
  const quantity = QUANTITY[metricId];
  const size = Math.abs(difference);
  if (!quantity || size === 0) return null;
  let best: string | null = null;
  let closest = TOLERANCE;
  for (const { name, value } of familiar(content, quantity)) {
    const off = Math.abs(value - size) / size;
    if (name !== answer && (off < closest || (best === null && off === closest))) {
      best = name;
      closest = off;
    }
  }
  return best;
}
