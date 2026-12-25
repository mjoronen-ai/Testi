/** The practice round, when a phone may hear its result, and what is shown by the bar. */
import { describe, expect, it } from "vitest";
import { randomAvatar } from "../../shared/avatar.ts";
import { DEFAULT_SETTINGS } from "../../shared/protocol.ts";
import { CLAP_BEAT_MS, CLAP_BUILD_MS, CLAP_FAST_MS, clapBeat, revealTimeline } from "../../shared/reveal.ts";
import { comparison } from "../../server/core/compare.ts";
import * as G from "../../server/core/game.ts";
import { resultMoments, revealOrder } from "../../server/core/order.ts";
import { createRng } from "../../server/core/random.ts";
import { playerView, revealView, type RoomInfo } from "../../server/core/views.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const content = loadContent();
const avatar = randomAvatar(createRng(3));
const room = (now: number): RoomInfo => ({ code: "ABCD", now, join: { url: "", addresses: [], address: null } });

function game(players: string[], practice = false) {
  const g = G.createGame(42, { ...DEFAULT_SETTINGS, practice });
  for (const id of players) G.addPlayer(g, id, id.toUpperCase(), avatar);
  G.start(g, content, 0);
  if (!practice) G.next(g, content, 0); // past the topic
  return g;
}

/** Answering, with the area question at 350 000 km². */
function areaRound(g: G.Game) {
  g.round!.question = content.questions.find((q) => q.id === "area-classic")!;
  g.round!.bar = 350_000;
  G.next(g, content, G.QUESTION_MS);
  return G.QUESTION_MS;
}

const say = (g: G.Game, player: string, text: string, now: number) =>
  G.submit(g, content, player, g.round!.id, text, now);

describe("the practice round", () => {
  it("starts with the lesson, then an easy question without points", () => {
    const g = game(["a", "b"], true);
    expect(g.phase).toBe("intro");
    expect(g.round).toBeNull();
    G.tick(g, content, G.INTRO_MS - 1);
    expect(g.phase).toBe("intro");
    G.tick(g, content, G.INTRO_MS);
    expect(g.phase).toBe("question");
    expect(g.round).toMatchObject({ number: 0, practice: true, double: false });
    expect(g.round!.question.difficulty).toBe(1);
    expect(g.round!.question.direction).toBe("min");
  });

  it("can be skipped, gives no points and leads straight to round one", () => {
    const g = game(["a", "b"], true);
    G.next(g, content, 100);
    const t0 = areaRound(g);
    say(g, "a", "Saksa", t0 + 1000);
    say(g, "b", "Japani", t0 + 2000);
    expect(g.phase).toBe("reveal");
    expect(revealView(g, content, t0 + 2000).jumps).toHaveLength(2);
    G.next(g, content, t0 + 3000);
    expect([...g.players.values()].map((p) => p.score)).toEqual([0, 0]);
    expect(playerView(g, content, "a", room(t0 + 3000))!.result).toMatchObject({ practice: true, breakdown: null, cleared: true });
    G.next(g, content, t0 + 4000);
    expect(g.phase).toBe("topic");
    expect(g.topic!.number).toBe(1);
    G.next(g, content, t0 + 5000);
    expect(g.round).toMatchObject({ number: 1, practice: false });
    expect(g.history).toHaveLength(0);
  });

  it("is left out of the rematch", () => {
    const g = game(["a"], true);
    let now = 0;
    for (let i = 0; i < 300 && g.phase !== "podium"; i++) G.next(g, content, (now += 100));
    expect(g.phase).toBe("podium");
    expect(g.history).toHaveLength(10);
    expect(g.settings.practice).toBe(false);
    G.next(g, content, now);
    expect(g.phase).toBe("topic");
    expect(g.topic!.number).toBe(1);
  });

  it("waits while paused", () => {
    const g = game(["a"], true);
    G.pause(g, 5000);
    G.resume(g, 65_000);
    expect(g.deadline).toBe(G.INTRO_MS + 60_000);
    expect(g.introStartedAt).toBe(60_000);
  });
});

describe("what a phone hears during the reveal", () => {
  function reveal() {
    const g = game(["a", "b", "c", "d", "e"]);
    const t0 = areaRound(g);
    say(g, "a", "Saksa", t0 + 1000); // best
    say(g, "b", "Venäjä", t0 + 2000); // worst jump
    say(g, "c", "Suomi", t0 + 3000); // knocks, then clears
    say(g, "c", "Japani", t0 + 4000);
    say(g, "d", "Norja", t0 + 5000); // only knocks
    G.next(g, content, t0 + 6000); // "e" never answers
    expect(g.phase).toBe("reveal");
    return { g, start: t0 + 6000 };
  }
  const names = { a: "Saksa", b: "Venäjä", c: "Japani", d: "Norja", e: null } as const;

  it("shows each player their own result only after their own jump", () => {
    const { g, start } = reveal();
    const moments = resultMoments(g, content);
    const { rejected, jumps } = revealOrder(g, content, g.round!);
    const timeline = revealTimeline(rejected.length, jumps.length);
    expect(jumps.map((j) => j.entityId.length > 0)).toEqual([true, true, true]);
    // The worst jump is heard of first, the best one last, and nobody before it has happened.
    expect(moments.get("d")!).toBeGreaterThan(timeline.rejectAt.at(-1)!);
    expect(moments.get("b")!).toBeGreaterThan(timeline.jumpAt[0]! + timeline.jumpMs);
    expect(moments.get("c")!).toBeGreaterThan(moments.get("b")!);
    expect(moments.get("a")!).toBeGreaterThan(timeline.jumpAt.at(-1)! + timeline.bestMs);
    expect(moments.get("e")!).toBe(timeline.outroAt);

    for (const [id, at] of moments) {
      expect(playerView(g, content, id, room(start + at - 1))!.result, `${id} too early`).toBeNull();
      expect(playerView(g, content, id, room(start + at))!.result, id).toMatchObject({ name: names[id as keyof typeof names] });
    }
  });

  it("never says anything about anybody else", () => {
    const { g, start } = reveal();
    for (let t = 0; t <= 16_000; t += 250) {
      for (const [id, own] of Object.entries(names)) {
        const text = JSON.stringify(playerView(g, content, id, room(start + t)));
        for (const other of Object.values(names)) {
          if (other && other !== own) expect(text, `${id} at ${t}`).not.toContain(other);
        }
        // Ranks and totals move only when the whole show has been seen.
        expect(playerView(g, content, id, room(start + t))!.me.score).toBe(0);
      }
    }
  });

  it("tells everything once the host has finished the show", () => {
    const { g, start } = reveal();
    G.next(g, content, start + 100);
    for (const id of Object.keys(names)) {
      expect(playerView(g, content, id, room(start + 100))!.result).toMatchObject({ final: true });
    }
  });
});

describe("by the bar", () => {
  it("shows familiar things on both sides and marks the players' answers", () => {
    const g = game(["a", "b"]);
    const t0 = areaRound(g);
    say(g, "a", "Saksa", t0 + 1000);
    say(g, "b", "Suomi", t0 + 2000);
    G.next(g, content, t0 + 3000);
    const { over, under } = revealView(g, content, t0 + 3000).line;
    expect(over.length).toBeGreaterThanOrEqual(3);
    expect(under.length).toBeGreaterThanOrEqual(3);
    expect(over.find((x) => x.name === "Saksa")?.playerIds).toEqual(["a"]);
    expect(under.find((x) => x.name === "Suomi")?.playerIds).toEqual(["b"]);
    // Both sides run downwards, so the nearest things meet at the bar.
    expect(over.at(-1)!.name).toBe("Saksa");
    const area = (name: string) => content.datasets.get("countries")!.dataset.entities.find((e) => e.name === name)!.values.area as number;
    for (const side of [over, under]) {
      expect(side.map((x) => area(x.name))).toEqual(side.map((x) => area(x.name)).sort((a, b) => b - a));
    }
  });

  it("compares a difference with something of the same size", () => {
    expect(comparison(content, "area", 11_576, "Suomi")).toBe("Qatar");
    expect(comparison(content, "area", -201_695, "Ranska")).toBe("Valko-Venäjä");
    expect(comparison(content, "population", 120_000, "Suomi")).toBe("Lahti");
    // Nothing is about that big, years cannot be compared, and an exact hit has no difference.
    expect(comparison(content, "area", 1, "Suomi")).toBeNull();
    expect(comparison(content, "born", 30, "x")).toBeNull();
    expect(comparison(content, "area", 0, "x")).toBeNull();
  });

  it("speeds the clapping up towards the best jump", () => {
    expect(clapBeat(null)).toBe(CLAP_BEAT_MS);
    expect(clapBeat(CLAP_BUILD_MS * 2)).toBe(CLAP_BEAT_MS);
    expect(clapBeat(1)).toBeLessThan(CLAP_FAST_MS + 2);
    expect(clapBeat(CLAP_BUILD_MS / 2)).toBeLessThan(clapBeat(CLAP_BUILD_MS * 0.9));
    expect(clapBeat(-5)).toBe(CLAP_BEAT_MS);
  });
});
