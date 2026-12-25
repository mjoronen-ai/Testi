/** The examples of the specification, checked against the real datasets. */
import { describe, expect, it } from "vitest";
import { recognize } from "../../server/core/match.ts";
import { metricOf, qualify } from "../../server/core/threshold.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const content = loadContent();
const all = [...content.datasets.values()];

function find(dataset: string, input: string) {
  const own = content.datasets.get(dataset)!;
  return recognize(input, own, all.filter((d) => d !== own));
}

function clears(questionId: string, bar: number, input: string): boolean {
  const question = content.questions.find((q) => q.id === questionId)!;
  const data = content.datasets.get(question.dataset)!.dataset;
  const found = find(question.dataset, input);
  if (found.kind !== "match") throw new Error(`"${input}" → ${JSON.stringify(found)}`);
  const entity = data.entities.find((e) => e.id === found.entityId)!;
  return qualify(entity, metricOf(data, question.metric), question.direction, bar)!.ok;
}

describe("specification examples", () => {
  const cases: [question: string, bar: number, over: string[], under: string[]][] = [
    ["mountain-classic", 5000, ["Ararat"], ["Mont Blanc"]],
    ["island-classic", 10000, ["Jamaika"], ["Kypros", "Kreeta"]],
    ["river-classic", 1000, ["Rein"], ["Seine"]],
    ["film-classic", 1e9, ["Yön ritari"], ["Leijonakuningas (1994)"]],
    ["olympics-since", 1960, ["Rooma"], ["Helsinki"]],
    ["eu-since", 1990, ["Suomi", "Ruotsi", "Itävalta"], ["Espanja"]],
    ["municipality-classic", 100000, ["Lahti"], ["Pori"]],
    ["municipality-limbo", 50000, ["Hyvinkää"], ["Porvoo"]],
    ["president-classic", 1950, ["Eisenhower"], ["Truman"]],
    ["atomic-classic", 50, ["jodi"], ["hopea"]],
    ["speakers-classic", 1e7, ["ruotsi"], ["suomi"]],
  ];
  for (const [question, bar, over, under] of cases) {
    it(`${question}: ${over.join(", ")} clears, ${under.join(", ")} does not`, () => {
      for (const name of over) expect(clears(question, bar, name), name).toBe(true);
      for (const name of under) expect(clears(question, bar, name), name).toBe(false);
    });
  }

  it("says which other list a known name is on", () => {
    for (const [asked, input, found] of [
      ["islands", "Seine", "rivers"],
      ["rivers", "Norja", "countries"],
      ["municipalities", "Saimaa", null],
    ] as const) {
      const r = find(asked, input);
      if (found) expect(r).toMatchObject({ kind: "otherDataset", found: expect.arrayContaining([expect.objectContaining({ datasetId: found })]) });
      else expect(r.kind).toBe("none");
    }
  });

  it("asks which Leijonakuningas is meant", () => {
    expect(find("films", "Leijonakuningas").kind).toBe("ambiguous");
  });
});
