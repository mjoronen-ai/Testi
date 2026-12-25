import { describe, expect, it } from "vitest";
import type { Dataset, Entity, Metric } from "../../shared/data.ts";
import { createRng } from "../../server/core/random.ts";
import {
  barCandidates, drawBar, fairBars, isNearMiss, MAX_VALID_SHARE, metricOf, MIN_FAMILIAR_VALID, MIN_VALID, qualifiers,
  qualify, valuesOf,
} from "../../server/core/threshold.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const content = loadContent();
const dataset = (id: string) => content.datasets.get(id)!.dataset;

describe("every question template", () => {
  for (const question of content.questions) {
    const data = dataset(question.dataset);
    const metric = metricOf(data, question.metric);

    it(`${question.id} produces a valid bar wherever it is asked`, () => {
      const rng = createRng(1);
      // Hard games have no familiarity rule, so every template must work there.
      expect(fairBars(data, question, "hard").length).toBeGreaterThan(0);
      for (const difficulty of ["easy", "mixed", "hard"] as const) {
        // Some templates are left out of easier games: no familiar answer is near enough.
        if (fairBars(data, question, difficulty).length === 0) continue;
        for (let i = 0; i < 10; i++) {
          const bar = drawBar(data, question, rng, difficulty, new Set());
          expect(bar).not.toBeNull();
          const valid = qualifiers(data, metric, question.direction, bar!);
          expect(valid.length).toBeGreaterThanOrEqual(3);
          expect(valid.length).toBeLessThan(data.entities.length);
        }
      }
    });

    if (question.thresholds !== "auto") continue;
    it(`${question.id}: every automatic bar follows the rules`, () => {
      const bars = barCandidates(data, question);
      expect(bars.length).toBeGreaterThan(0);
      const passes = (v: number, bar: number) => (question.direction === "min" ? v >= bar : v <= bar);
      for (const { bar } of bars) {
        const withValue = data.entities.filter((e) => valuesOf(e, metric.id).length > 0);
        const good = withValue.filter((e) => valuesOf(e, metric.id).some((v) => passes(v, bar)));
        expect(good.length).toBeGreaterThanOrEqual(MIN_VALID);
        expect(good.length).toBeLessThanOrEqual(withValue.length * MAX_VALID_SHARE);
        expect(good.filter((e) => e.familiarity === 3).length).toBeGreaterThanOrEqual(MIN_FAMILIAR_VALID);
        const trap = withValue.some(
          (e) => e.familiarity === 3 && !good.includes(e) && valuesOf(e, metric.id).some((v) => isNearMiss(v, bar, metric)),
        );
        expect(trap).toBe(true);
        for (const e of withValue.filter((x) => x.familiarity >= metric.zoneFamiliarity)) {
          for (const v of valuesOf(e, metric.id)) {
            if (metric.uncertainty > 0) expect(Math.abs(v - bar)).toBeGreaterThan(Math.abs(bar) * metric.uncertainty);
          }
        }
      }
    });
  }

  it("has a source and a date for every metric", () => {
    for (const { dataset: d } of content.datasets.values()) {
      for (const m of d.metrics) {
        expect(m.source.url).toMatch(/^https:/);
        expect(m.source.date).toMatch(/^\d{4}/);
        expect(m.source.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(m.definition.length).toBeGreaterThan(5);
      }
    }
  });
});

const source = { name: "test", url: "https://example.org", date: "2026", retrieved: "2026-01-01", license: "CC0" };
const metric = (over: Partial<Metric> = {}): Metric => ({
  id: "v", unit: "", scale: "linear", uncertainty: 0, source, definition: "testing", showDefinition: false,
  format: "integer", zoneFamiliarity: 1, ...over,
});
const entity = (v: number | number[], over: Partial<Entity> = {}): Entity => ({
  id: "e", name: "E", aliases: [], familiarity: 3, values: { v }, ...over,
});

describe("clearing the bar", () => {
  it("gives the benefit of the doubt inside the uncertainty zone, scoring at the bar", () => {
    const m = metric({ uncertainty: 0.1 });
    expect(qualify(entity(95), m, "min", 100)).toEqual({ ok: true, scored: 100, actual: 95, benefit: true });
    expect(qualify(entity(89), m, "min", 100)?.ok).toBe(false);
    expect(qualify(entity(105), m, "max", 100)).toEqual({ ok: true, scored: 100, actual: 105, benefit: true });
    expect(qualify(entity(111), m, "max", 100)?.ok).toBe(false);
  });

  it("is exact when there is no uncertainty", () => {
    expect(qualify(entity(47), metric(), "min", 50)?.ok).toBe(false);
    expect(qualify(entity(50), metric(), "min", 50)).toMatchObject({ ok: true, scored: 50 });
  });

  it("uses the value nearest the bar when there are several", () => {
    const olympics = entity([1932, 1984, 2028]);
    expect(qualify(olympics, metric(), "min", 1960)).toMatchObject({ ok: true, scored: 1984 });
    expect(qualify(olympics, metric(), "max", 1960)).toMatchObject({ ok: true, scored: 1932 });
    expect(qualify(olympics, metric(), "min", 2040)).toMatchObject({ ok: false, actual: 2028 });
  });

  it("accepts an entity whose range straddles the bar", () => {
    const france = entity(8, { ranges: { v: [8, 11] } });
    expect(qualify(france, metric(), "min", 10)).toMatchObject({ ok: true, scored: 10, actual: 8 });
    expect(qualify(france, metric(), "min", 12)?.ok).toBe(false);
  });

  it("has no answer for a missing value", () => {
    expect(qualify({ ...entity(1), values: {} }, metric(), "min", 1)).toBeNull();
  });
});

describe("a bad bar is refused", () => {
  it("does not draw 300 000 km², where Italy and the Philippines are disputed", () => {
    const bars = barCandidates(dataset("countries"), { metric: "area", direction: "min" }).map((c) => c.bar);
    expect(bars).not.toContain(300_000);
  });

  it("does not reuse a bar while fresh ones remain", () => {
    const data: Dataset = dataset("countries");
    const question = content.questions.find((q) => q.id === "borders-max")!;
    const rng = createRng(5);
    const first = drawBar(data, question, rng, "mixed", new Set())!;
    for (let i = 0; i < 10; i++) {
      expect(drawBar(data, question, rng, "mixed", new Set([`borders-max@${first}`]))).not.toBe(first);
    }
  });
});
