/**
 * The question quality rule: in easy and mixed games a familiar answer must be among the
 * nearest ones, so that a round rewards knowing sizes, not knowing rarities.
 */
import { describe, expect, it } from "vitest";
import * as G from "../../server/core/game.ts";
import { FAMILIAR_WITHIN, familiarRank, metricOf, type Difficulty } from "../../server/core/threshold.ts";
import { loadContent } from "../../server/src/data-loader.ts";
import { DEFAULT_SETTINGS } from "../../shared/protocol.ts";

const content = loadContent();
const datasetOf = (id: string) => content.datasets.get(id)!.dataset;
const categories = G.categoriesOf(content).map((c) => c.id);
const LEVELS: Difficulty[] = ["easy", "mixed", "hard"];

/** Plays a whole game on space bar alone and returns what was asked. */
function play(seed: number, difficulty: Difficulty, chosen: string[]) {
  const game = G.createGame(seed, { ...DEFAULT_SETTINGS, rounds: 15, difficulty, categories: chosen, practice: false });
  G.addPlayer(game, "p1", "Aino", { body: 0, color: 0, eyes: 0, mouth: 0, hat: 0, accessory: 0, cheer: 0 });
  const asked: { question: (typeof content.questions)[number]; bar: number }[] = [];
  let now = 0;
  G.start(game, content, now);
  while (game.phase !== "podium") {
    // The raise contest has its own, fixed bars and its own rule.
    if (game.phase === "question" && !game.round!.raise) asked.push({ question: game.round!.question, bar: game.round!.bar });
    G.next(game, content, (now += 1000));
  }
  return asked;
}

describe("three thousand simulated games", () => {
  it("never ask an unfair bar in easy or mixed games, and every chosen topic has questions", () => {
    const broken: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const difficulty = LEVELS[i % 3]!;
      // Every third game of each level uses one topic only.
      const chosen = i % 9 < 3 ? [categories[Math.floor(i / 9) % categories.length]!] : [];
      const asked = play(i * 7919 + 1, difficulty, chosen);
      const contest = content.raises!.some((r) => !chosen.length || chosen.includes(datasetOf(r.dataset).category));
      expect(asked).toHaveLength(contest ? 14 : 15);
      for (const { question, bar } of asked) {
        const dataset = datasetOf(question.dataset);
        const metric = metricOf(dataset, question.metric);
        const rank = familiarRank(dataset, metric, question.direction, bar);
        if (rank > FAMILIAR_WITHIN[difficulty]) broken.push(`${difficulty} ${question.id}@${bar}: ${rank}`);
        if (chosen.length && !chosen.includes(dataset.category)) broken.push(`${chosen[0]} got ${question.id}`);
      }
    }
    expect([...new Set(broken)]).toEqual([]);
  }, 60_000);

  it("still starts when the only question has no fair bar", () => {
    const only = content.questions.find((q) => q.id === "municipality-max")!;
    const game = G.createGame(5, { ...DEFAULT_SETTINGS, practice: false });
    G.addPlayer(game, "p1", "Aino", { body: 0, color: 0, eyes: 0, mouth: 0, hat: 0, accessory: 0, cheer: 0 });
    const one = { datasets: content.datasets, questions: [only] };
    expect(G.start(game, one, 0)).toBe(true);
    G.next(game, one, 0); // past the topic
    expect(game.round!.question.id).toBe("municipality-max");
  });

  it("ranks a familiar answer by how many valid answers are nearer the bar", () => {
    const countries = datasetOf("countries");
    const area = metricOf(countries, "area");
    expect(familiarRank(countries, area, "min", 350000)).toBe(1);
    expect(familiarRank(countries, area, "max", 2500)).toBeGreaterThan(8);
  });
});
