/** The moment before a question: who chooses the topic, and the golden jump. */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { randomAvatar } from "../../shared/avatar.ts";
import { DEFAULT_SETTINGS, type Settings } from "../../shared/protocol.ts";
import * as G from "../../server/core/game.ts";
import { createRng } from "../../server/core/random.ts";
import { chooserFor, drawTopics } from "../../server/core/topic.ts";
import { hostView, playerView, type RoomInfo } from "../../server/core/views.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const content = loadContent();
const avatar = randomAvatar(createRng(3));
const room = (now: number): RoomInfo => ({ code: "ABCD", now, join: { url: "", addresses: [], address: null } });
const categoryOf = (dataset: string) => content.datasets.get(dataset)!.dataset.category;

function game(players: string[], settings: Partial<Settings> = {}, seed = 42) {
  const g = G.createGame(seed, { ...DEFAULT_SETTINGS, practice: false, ...settings });
  for (const id of players) G.addPlayer(g, id, id.toUpperCase(), avatar);
  G.start(g, content, 0);
  return g;
}

/** Plays the round that the topic leads to, on the space bar, up to the next topic. */
function playRound(g: G.Game) {
  // Read through a function, or the compiler believes the phase cannot change.
  const phase = () => g.phase;
  while (phase() === "topic") G.next(g, content, 0);
  while (phase() !== "topic" && phase() !== "podium") G.next(g, content, 0);
}

describe("choosing a topic", () => {
  it("is drawn by the game the first time, shown, and then asked", () => {
    const g = game(["a", "b"]);
    expect(g.phase).toBe("topic");
    expect(g.topic).toMatchObject({ number: 1, chooserId: null });
    expect(g.topic!.options).toHaveLength(3);
    expect(new Set(g.topic!.options).size).toBe(3);
    const category = g.topic!.category!;
    expect(g.topic!.options).toContain(category);
    expect(g.deadline).toBe(G.TOPIC_SHOW_MS);
    // The question is not told yet, to anyone.
    expect(hostView(g, content, room(0)).question).toBeNull();
    expect(playerView(g, content, "a", room(0))!.question).toBeNull();
    G.tick(g, content, G.TOPIC_SHOW_MS);
    expect(g.phase).toBe("question");
    expect(categoryOf(g.round!.question.dataset)).toBe(category);
  });

  it("belongs to whoever is last, and only they see the options", () => {
    const g = game(["a", "b", "c"]);
    playRound(g);
    g.players.get("a")!.score = 500;
    g.players.get("b")!.score = 100;
    g.players.get("c")!.score = 900;
    G.toLobby(g);
    G.start(g, content, 0);
    playRound(g);
    const { topic } = g;
    expect(g.phase).toBe("topic");
    expect(topic!.number).toBe(2);
    const lowest = [...g.players.values()].sort((x, y) => x.score - y.score)[0]!;
    expect(g.players.get(topic!.chooserId!)!.score).toBe(lowest.score);
    expect(g.deadline).toBe(G.TOPIC_CHOOSE_MS);
    for (const id of ["a", "b", "c"]) {
      const view = playerView(g, content, id, room(0))!.topic!;
      expect(view.options !== null).toBe(id === topic!.chooserId);
      expect(view.chooser).toBe(g.players.get(topic!.chooserId!)!.name);
    }
    const other = ["a", "b", "c"].find((id) => id !== topic!.chooserId)!;
    expect(G.chooseTopic(g, other, topic!.options[0]!, 10)).toBe(false);
    expect(G.chooseTopic(g, topic!.chooserId!, "not-offered", 10)).toBe(false);
    expect(G.chooseTopic(g, topic!.chooserId!, topic!.options[1]!, 10)).toBe(true);
    expect(g.topic!.category).toBe(g.topic!.options[1]);
    expect(g.deadline).toBe(10 + G.TOPIC_SHOW_MS);
    expect(G.chooseTopic(g, topic!.chooserId!, topic!.options[0]!, 20)).toBe(false);
  });

  it("is drawn by the game if nobody chooses in time or the chooser leaves", () => {
    for (const leave of [false, true]) {
      const g = game(["a", "b"]);
      playRound(g);
      expect(g.topic!.category).toBeNull();
      if (leave) G.removePlayer(g, content, g.topic!.chooserId!, 1000);
      else G.tick(g, content, g.deadline!);
      expect(g.phase).toBe("topic");
      expect(g.topic!.options).toContain(g.topic!.category);
      expect(g.deadline).toBe((leave ? 1000 : G.TOPIC_CHOOSE_MS) + G.TOPIC_SHOW_MS);
    }
  });

  it("never lets the same player choose twice in a row", () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 1, max: 5 }), (seed, count) => {
        const g = game(Array.from({ length: count }, (_, i) => `p${i}`), { rounds: 15 }, seed);
        let previous: string | null = null;
        while (g.phase !== "podium") {
          if (g.phase === "topic") {
            const chooser = g.topic!.chooserId;
            if (chooser !== null) expect(chooser).not.toBe(previous);
            previous = chooser;
          }
          playRound(g);
        }
      }),
      { numRuns: 25 },
    );
  });

  it("offers the previous topic only when there is nothing else, and unasked ones first", () => {
    const topics = fc.uniqueArray(fc.constantFrom<string>("a", "b", "c", "d", "e", "f"), { minLength: 1 });
    fc.assert(
      fc.property(topics, topics, fc.integer(), (all, fresh, seed) => {
        const previous = all[0]!;
        const options = drawTopics(all, new Set(fresh), previous, createRng(seed));
        expect(options).toHaveLength(Math.min(3, all.length));
        expect(new Set(options).size).toBe(options.length);
        if (all.length > 3) expect(options).not.toContain(previous);
        const rest = all.filter((t) => t !== previous && !options.includes(t));
        // Nothing unasked is passed over for something already asked.
        if (rest.some((t) => fresh.includes(t))) expect(options.every((t) => fresh.includes(t))).toBe(true);
      }),
    );
  });

  it("chooses among those who are there", () => {
    const rng = createRng(1);
    const players = [
      { id: "a", score: 0, connected: false },
      { id: "b", score: 5, connected: true },
      { id: "c", score: 9, connected: true },
    ];
    expect(chooserFor(players, null, rng)).toBe("b");
    expect(chooserFor(players, "b", rng)).toBe("c");
    expect(chooserFor(players.slice(0, 2), "b", rng)).toBeNull();
  });
});

describe("the golden jump", () => {
  it("can be called and taken back while the topic is up, once a game", () => {
    const g = game(["a", "b"], { rounds: 5 });
    expect(playerView(g, content, "a", room(0))!.topic!.golden).toBe("open");
    expect(G.setGolden(g, "a", true)).toBe(true);
    expect(playerView(g, content, "a", room(0))!.topic!.golden).toBe("armed");
    expect(G.setGolden(g, "a", false)).toBe(true);
    expect(G.setGolden(g, "a", true)).toBe(true);
    // The host hears how many, not who; other phones hear nothing of it.
    const host = hostView(g, content, room(0)).topic!;
    expect(host.golden).toBe(1);
    expect(JSON.stringify(host.chooser)).not.toContain('"a"');
    expect(playerView(g, content, "b", room(0))!.topic!.golden).toBe("open");
    G.next(g, content, 0);
    expect(G.setGolden(g, "b", true)).toBe(false);
    expect(g.round!.golden).toEqual(new Set(["a"]));
    expect(hostView(g, content, room(0)).golden).toBe(1);
    expect(playerView(g, content, "a", room(0))!.golden).toBe(true);
    expect(playerView(g, content, "b", room(0))!.golden).toBe(false);
    playRound(g);
    expect(playerView(g, content, "a", room(0))!.topic!.golden).toBe("used");
    expect(G.setGolden(g, "a", true)).toBe(false);
    // A new game brings it back.
    G.toLobby(g);
    G.start(g, content, 0);
    expect(G.setGolden(g, "a", true)).toBe(true);
  });

  it("stays with the round when the host skips the question", () => {
    const g = game(["a"]);
    G.setGolden(g, "a", true);
    G.next(g, content, 0);
    const first = g.round!.question.id;
    G.skip(g, content, 0);
    expect(g.round!.question.id).not.toBe(first);
    expect(g.round!.golden).toEqual(new Set(["a"]));
  });

  it("is not there in the double round, and says which chance is the last", () => {
    const g = game(["a"], { rounds: 5 });
    const seen: [number, boolean, boolean][] = [];
    while (g.phase !== "podium") {
      if (g.phase === "topic") seen.push([g.topic!.number, G.goldenOpen(g), hostView(g, content, room(0)).topic!.lastChance]);
      // With a chooser the window opens only once the topic is known.
      if (g.phase === "topic" && g.topic!.category === null) {
        G.next(g, content, 0);
        seen[seen.length - 1]![1] = G.goldenOpen(g);
      }
      playRound(g);
    }
    expect(seen).toEqual([1, 2, 3, 4, 5].map((n) => [n, n < 5, n === 4]));
  });

  it("doubles the player's points for the round", () => {
    const g = game(["a", "b"]);
    g.topic!.category = "geography";
    G.setGolden(g, "a", true);
    G.next(g, content, 0);
    g.round!.question = content.questions.find((q) => q.id === "area-classic")!;
    g.round!.bar = 350_000;
    G.next(g, content, G.QUESTION_MS);
    const now = G.QUESTION_MS + 1000;
    G.submit(g, content, "a", g.round!.id, "Japani", now);
    G.submit(g, content, "b", g.round!.id, "Japani", now);
    const a = g.round!.scores.get("a")!;
    const b = g.round!.scores.get("b")!;
    expect(a.total).toBe(2 * b.total);
    G.next(g, content, now);
    expect(g.players.get("a")!.score).toBe(a.total);
    expect(playerView(g, content, "a", room(now))!.result).toMatchObject({ golden: true, breakdown: { doubled: b.total } });
  });
});
