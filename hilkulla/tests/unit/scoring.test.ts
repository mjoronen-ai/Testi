import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { closeness, scoreRound, type ScoreContext, type ScoredAnswer } from "../../server/core/scoring.ts";
import { metricOf, qualifiers, qualify } from "../../server/core/threshold.ts";
import { loadContent } from "../../server/src/data-loader.ts";

describe("golden case: a country with an area of at least 350 000 km²", () => {
  const countries = loadContent().datasets.get("countries")!.dataset;
  const metric = metricOf(countries, "area");
  const bar = 350_000;
  const valid = qualifiers(countries, metric, "min", bar).map((x) => x.q.scored);
  const country = (name: string) => countries.entities.find((e) => e.name === name)!;
  const area = (name: string) => country(name).values.area as number;

  const rows: [string, number, number, number, number][] = [
    // country, km², seconds, rejections, points
    ["Saksa", 357_114, 6, 0, 1200],
    ["Saksa", 357_114, 14, 0, 1182],
    ["Japani", 377_930, 4, 0, 972],
    ["Ranska", 551_695, 5, 0, 804],
    ["Espanja", 505_992, 20, 1, 672],
    ["Egypti", 1_002_450, 9, 0, 606],
    ["Brasilia", 8_515_767, 3, 0, 360],
    ["Venäjä", 17_098_242, 2, 0, 350],
  ];

  it("uses the areas in world-countries", () => {
    for (const [name, km2] of rows) expect(area(name)).toBe(km2);
    expect(area("Suomi")).toBe(338_424);
  });

  it("rejects Finland", () => {
    expect(qualify(country("Suomi"), metric, "min", bar)?.ok).toBe(false);
  });

  it("gives exactly the expected points", () => {
    const answers: ScoredAnswer[] = rows.map(([name, km2, s, rejections], i) => ({
      playerId: `${name}-${i}`, value: km2, elapsedMs: s * 1000, rejections,
    }));
    const scores = scoreRound(answers, { scale: "log", direction: "min", valid, answerMs: 40_000, double: false });
    expect(scores.map((s) => s.total)).toEqual(rows.map((r) => r[4]));
  });

  it("doubles in the last round", () => {
    const [s] = scoreRound([{ playerId: "a", value: 357_114, elapsedMs: 1000, rejections: 0 }], {
      scale: "log", direction: "min", valid, answerMs: 40_000, double: true,
    });
    expect(s!.total).toBe(2400);
    expect(s!.doubled).toBe(1200);
  });
});

/* ---------- rules of chapter 4 as properties ---------- */

interface Case {
  ctx: ScoreContext;
  answers: ScoredAnswer[];
}

const roundCase = (rejections: fc.Arbitrary<number>): fc.Arbitrary<Case> =>
  fc
    .record({
      scale: fc.constantFrom<"log" | "linear">("log", "linear"),
      direction: fc.constantFrom<"min" | "max">("min", "max"),
      valid: fc.uniqueArray(fc.integer({ min: 1, max: 20_000_000 }), { minLength: 1, maxLength: 80 }),
      answerMs: fc.constantFrom(20_000, 40_000, 60_000),
      // Few distinct values among many players, so that groups and near-ties are common.
      players: fc.array(
        fc.record({ pick: fc.nat(), elapsed: fc.double({ min: 0, max: 1.4, noNaN: true }), rejections }),
        { minLength: 1, maxLength: 50 },
      ),
      clustered: fc.boolean(),
    })
    .map(({ scale, direction, valid, answerMs, players, clustered }) => {
      // Clustered: values right next to each other, the hard case for keeping groups apart.
      const values = clustered ? valid.map((_, i) => 1_000_000 + i) : valid;
      return {
        ctx: { scale, direction, valid: values, answerMs, double: false },
        answers: players.map((p, i) => ({
          playerId: `p${i}`,
          value: values[p.pick % values.length]!,
          elapsedMs: Math.round(p.elapsed * answerMs),
          rejections: p.rejections,
        })),
      };
    });

const better = (ctx: ScoreContext, a: number, b: number) => (ctx.direction === "min" ? a < b : a > b);

describe("scoring rules hold for random rounds", () => {
  const config = { numRuns: 3000 };

  it("a better answer always beats a worse one, however fast, at equal rejections", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 }).chain((r) => roundCase(fc.constant(r))), ({ ctx, answers }) => {
        const scores = scoreRound(answers, ctx);
        answers.forEach((a, i) =>
          answers.forEach((b, j) => {
            if (better(ctx, a.value, b.value)) expect(scores[i]!.total).toBeGreaterThan(scores[j]!.total);
          }),
        );
      }),
      config,
    );
  });

  it("among equal values the faster player never gets less, at equal rejections", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 }).chain((r) => roundCase(fc.constant(r))), ({ ctx, answers }) => {
        const scores = scoreRound(answers, ctx);
        answers.forEach((a, i) =>
          answers.forEach((b, j) => {
            if (a.value === b.value && a.elapsedMs <= b.elapsedMs) {
              expect(scores[i]!.total).toBeGreaterThanOrEqual(scores[j]!.total);
            }
          }),
        );
      }),
      config,
    );
  });

  it("a golden jump doubles only its owner's points, and order holds among equal multipliers", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 }).chain((r) => roundCase(fc.constant(r))),
        fc.array(fc.boolean(), { minLength: 50, maxLength: 50 }),
        ({ ctx, answers }, flags) => {
          const plain = scoreRound(answers, ctx);
          const golden = answers.map((a, i) => ({ ...a, golden: flags[i]! }));
          const scores = scoreRound(golden, ctx);
          golden.forEach((a, i) => {
            expect(scores[i]!.total).toBe(plain[i]!.total * (a.golden ? 2 : 1));
            expect(scores[i]!.total - scores[i]!.doubled).toBe(plain[i]!.total);
            golden.forEach((b, j) => {
              if (a.golden === b.golden && better(ctx, a.value, b.value)) {
                expect(scores[i]!.total).toBeGreaterThan(scores[j]!.total);
              }
            });
          });
        },
      ),
      config,
    );
  });

  it("keeps accepted answers between 300 and 1200 before rejections, and the parts add up", () => {
    fc.assert(
      fc.property(roundCase(fc.integer({ min: 0, max: 2 })), fc.boolean(), ({ ctx, answers }, double) => {
        for (const s of scoreRound(answers, { ...ctx, double })) {
          const beforeRejections = s.base + s.bestOfRound + s.perfect + s.spacing + s.slow;
          expect(beforeRejections).toBeGreaterThanOrEqual(300);
          expect(beforeRejections).toBeLessThanOrEqual(1200);
          expect(s.total).toBeLessThanOrEqual(double ? 2400 : 1200);
          expect(beforeRejections + s.rejected + s.doubled).toBe(s.total);
          expect(Number.isInteger(s.total)).toBe(true);
        }
      }),
      config,
    );
  });

  it("handles a dataset where best and worst coincide", () => {
    expect(closeness(5, { scale: "linear", direction: "min", valid: [5, 5] })).toBe(1);
  });
});
