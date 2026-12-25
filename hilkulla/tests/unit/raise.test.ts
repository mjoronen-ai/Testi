/** The raise contest: five rising bars, three misses in all, and 1 200 points at most. */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { RaiseQuestion } from "../../shared/data.ts";
import { randomAvatar } from "../../shared/avatar.ts";
import { DEFAULT_SETTINGS, type Settings } from "../../shared/protocol.ts";
import { RAISE_ANSWER_MS, RAISE_INTRO_MS, RAISE_JUMP_MS, RAISE_SEEN_MS } from "../../shared/reveal.ts";
import * as G from "../../server/core/game.ts";
import { createRng } from "../../server/core/random.ts";
import { LEVEL_POINTS, RAISE_FAMILIAR_AT_TOP, raisePoints, raiseRoundFor } from "../../server/core/raise.ts";
import { metricOf, qualify } from "../../server/core/threshold.ts";
import { hostView, playerView, type RoomInfo } from "../../server/core/views.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const content = loadContent();
const avatar = randomAvatar(createRng(3));
const room = (now: number): RoomInfo => ({ code: "ABCD", now, join: { url: "", addresses: [], address: null } });

/** A game that has been played up to the rules of its raise contest. */
function contest(players: string[], settings: Partial<Settings> = {}, seed = 7) {
  const g = G.createGame(seed, { ...DEFAULT_SETTINGS, practice: false, rounds: 10, ...settings });
  for (const id of players) G.addPlayer(g, id, id.toUpperCase(), avatar);
  G.start(g, content, 0);
  let steps = 0;
  while (!g.round?.raise) {
    G.next(g, content, 0);
    if (++steps > 100) throw new Error(`no contest: ${g.phase}`);
  }
  return g;
}

const raiseOf = (g: G.Game): RaiseQuestion => content.raises!.find((r) => r.id === g.round!.raise!.id)!;

/** Names that clear the current bar, and names that do not. */
function names(g: G.Game) {
  const r = raiseOf(g);
  const data = content.datasets.get(r.dataset)!.dataset;
  const metric = metricOf(data, r.metric);
  const over: { id: string; name: string }[] = [];
  const under: { id: string; name: string }[] = [];
  for (const e of data.entities) {
    const q = qualify(e, metric, r.direction, g.round!.bar);
    if (q) (q.ok ? over : under).push(e);
  }
  return { over, under };
}

const phase = (g: G.Game) => g.phase;
const answer = (g: G.Game, id: string, name: string, now = 0) => G.submit(g, content, id, g.round!.id, name, now);

describe("when the contest is played", () => {
  it("is once around the middle of a long game and never in a short one", () => {
    expect([5, 10, 15].map(raiseRoundFor)).toEqual([null, 5, 8]);
    for (const rounds of [5, 10, 15] as const) {
      const g = G.createGame(3, { ...DEFAULT_SETTINGS, practice: false, rounds });
      G.addPlayer(g, "a", "A", avatar);
      G.start(g, content, 0);
      const contests: number[] = [];
      for (let steps = 0; phase(g) !== "podium" && steps < 400; steps++) {
        G.next(g, content, 0);
        if (g.round?.raise && !contests.includes(g.round.number)) contests.push(g.round.number);
      }
      expect(phase(g)).toBe("podium");
      expect(contests).toEqual(rounds === 5 ? [] : [raiseRoundFor(rounds)]);
    }
  });

  it("has four questions, each with enough familiar answers over its highest bar", () => {
    expect(content.raises).toHaveLength(4);
    for (const r of content.raises!) {
      const data = content.datasets.get(r.dataset)!.dataset;
      const metric = metricOf(data, r.metric);
      const familiar = data.entities.filter((e) => e.familiarity === 3 && qualify(e, metric, r.direction, r.bars[4]!)?.ok);
      expect(familiar.length, r.id).toBeGreaterThanOrEqual(RAISE_FAMILIAR_AT_TOP);
    }
  });

  it("is left out when the chosen topics have no question for it", () => {
    const g = G.createGame(3, { ...DEFAULT_SETTINGS, practice: false, rounds: 10, categories: ["history"] });
    G.addPlayer(g, "a", "A", avatar);
    G.start(g, content, 0);
    for (let steps = 0; phase(g) !== "podium" && steps < 200; steps++) {
      G.next(g, content, 0);
      expect(g.round?.raise ?? null).toBeNull();
    }
  });
});

describe("the heights", () => {
  it("is worth 100, 150, 250, 300 and 400, 1 200 in all", () => {
    expect([...LEVEL_POINTS]).toEqual([100, 150, 250, 300, 400]);
    expect(raisePoints(5)).toBe(1200);
    expect([0, 1, 2, 3, 4].map(raisePoints)).toEqual([0, 100, 250, 500, 800]);
  });

  it("run in turn on the clock, with the jumps between them", () => {
    const g = contest(["a", "b"]);
    const before = new Map([...g.players.values()].map((p) => [p.id, p.score]));
    expect(g.phase).toBe("question");
    expect(g.round!.raise!.level).toBe(-1);
    expect(g.deadline).toBe(RAISE_INTRO_MS);
    let now = RAISE_INTRO_MS;
    for (let level = 0; level < 5; level++) {
      G.tick(g, content, now);
      expect(g.phase).toBe("answering");
      expect(g.round!.raise!.level).toBe(level);
      expect(g.round!.bar).toBe(raiseOf(g).bars[level]);
      expect(g.deadline).toBe(now + RAISE_ANSWER_MS);
      const { over } = names(g);
      // A new name every time; the phones' old round ids are dead.
      expect(answer(g, "a", over[level]!.name, now).kind).toBe("accepted");
      expect(G.submit(g, content, "b", g.round!.id - 1, over[level]!.name, now).kind).toBe("closed");
      expect(answer(g, "b", over[level]!.name, now).kind).toBe("accepted");
      // Everyone has answered, so the jumps start at once.
      expect(g.phase).toBe("reveal");
      expect(g.deadline).toBe(now + RAISE_JUMP_MS);
      now += RAISE_JUMP_MS;
    }
    G.tick(g, content, now);
    expect(g.phase).toBe("scoreboard");
    for (const [id, score] of before) expect(g.players.get(id)!.score).toBe(score + 1200);
  });

  it("does not take the same answer twice", () => {
    const g = contest(["a", "b"]);
    G.next(g, content, 0);
    const first = names(g).over.at(-1)!;
    expect(answer(g, "a", first.name).kind).toBe("accepted");
    expect(answer(g, "b", names(g).over[0]!.name).kind).toBe("accepted");
    G.next(g, content, 0);
    expect(g.phase).toBe("answering");
    const misses = g.round!.raise!.contenders.get("a")!.misses;
    expect(answer(g, "a", first.name)).toEqual({ kind: "used", name: first.name });
    // Saying it again costs nothing, and another name still counts.
    expect(g.round!.raise!.contenders.get("a")!.misses).toBe(misses);
    expect(playerView(g, content, "a", room(0))!.raise!.used).toContain(first.name);
    expect(playerView(g, content, "b", room(0))!.raise!.used).not.toContain(first.name);
  });

  it("drops a player on the third miss of the whole contest, and on running out of time", () => {
    const g = contest(["a", "b", "c"]);
    G.next(g, content, 0);
    const miss = (id: string, i: number) => answer(g, id, names(g).under[i]!.name);
    expect(miss("a", 0)).toMatchObject({ kind: "rejected", attemptsLeft: 2 });
    expect(answer(g, "a", names(g).over[0]!.name).kind).toBe("accepted");
    expect(miss("b", 0).kind).toBe("rejected");
    expect(answer(g, "b", names(g).over[0]!.name).kind).toBe("accepted");
    // c never answers: time runs out.
    G.tick(g, content, RAISE_ANSWER_MS);
    expect(g.phase).toBe("reveal");
    expect(g.round!.raise!.contenders.get("c")!.outAt).toBe(0);
    G.next(g, content, 0);
    expect(miss("a", 1)).toMatchObject({ kind: "rejected", attemptsLeft: 1 });
    expect(miss("a", 2)).toMatchObject({ kind: "rejected", attemptsLeft: 0 });
    expect(g.round!.raise!.contenders.get("a")!.outAt).toBe(1);
    expect(answer(g, "a", names(g).over[1]!.name).kind).toBe("closed");
    expect(playerView(g, content, "a", room(0))!.answer).toBeNull();
    expect(playerView(g, content, "a", room(0))!.raise!.state).toBe("out");
    expect(answer(g, "c", names(g).over[1]!.name).kind).toBe("closed");
  });

  it("waits the whole time for a phone that has dropped, and lets it come back", () => {
    const g = contest(["a", "b"]);
    G.next(g, content, 0);
    G.setConnected(g, content, "b", false, 1000);
    answer(g, "a", names(g).over[0]!.name, 2000);
    expect(g.phase).toBe("answering");
    G.setConnected(g, content, "b", true, 9000);
    expect(playerView(g, content, "b", room(9000))!.answer).not.toBeNull();
    expect(answer(g, "b", names(g).over[0]!.name, 9500).kind).toBe("accepted");
    expect(g.phase).toBe("reveal");
  });

  it("keeps latecomers out until the next round", () => {
    const g = contest(["a"]);
    G.next(g, content, 0);
    G.addPlayer(g, "late", "LATE", avatar);
    expect(answer(g, "late", names(g).over[0]!.name).kind).toBe("closed");
    expect(playerView(g, content, "late", room(0))!.raise!.state).toBe("watching");
  });

  it("is started over with another question when skipped, and no points are given", () => {
    const g = contest(["a", "b"]);
    const first = g.round!.raise!.id;
    const before = g.players.get("a")!.score;
    G.next(g, content, 0);
    answer(g, "a", names(g).over[0]!.name);
    G.skip(g, content, 100);
    expect(g.phase).toBe("question");
    expect(g.round!.raise!.level).toBe(-1);
    expect(g.round!.raise!.id).not.toBe(first);
    expect(g.round!.raise!.contenders.size).toBe(0);
    expect(g.players.get("a")!.score).toBe(before);
  });
});

describe("what is told, and when", () => {
  it("never sends a phone the answers, and holds back the outcome until the jumps", () => {
    const g = contest(["a", "b"]);
    G.next(g, content, 0);
    const [right, wrong] = [names(g).over[0]!, names(g).under[0]!];
    answer(g, "a", right.name);
    // b sees nothing of what a wrote.
    expect(JSON.stringify(playerView(g, content, "b", room(0)))).not.toContain(right.name);
    answer(g, "b", wrong.name);
    G.tick(g, content, RAISE_ANSWER_MS);
    expect(g.phase).toBe("reveal");
    const at = (ms: number, id: string) => playerView(g, content, id, room(RAISE_ANSWER_MS + ms))!.raise!;
    expect(at(0, "b")).toMatchObject({ state: "in", seen: false, cleared: 0 });
    expect(at(RAISE_SEEN_MS, "b")).toMatchObject({ state: "out", seen: true, cleared: 0 });
    expect(at(0, "a")).toMatchObject({ seen: false, cleared: 0, points: 0 });
    expect(at(RAISE_SEEN_MS, "a")).toMatchObject({ seen: true, cleared: 1, points: 100 });
    // The host, on the other hand, shows both jumps, with what was answered.
    const jumps = hostView(g, content, room(RAISE_ANSWER_MS)).raise!.jumps!;
    expect(jumps.map((j) => [j.playerId, j.ok, j.answer])).toEqual([["a", true, right.name], ["b", false, wrong.name]]);
    expect(hostView(g, content, room(0)).reveal).toBeNull();
  });

  it("shows the host who has answered but not what, while the height is open", () => {
    const g = contest(["a", "b"]);
    G.next(g, content, 0);
    const right = names(g).over[0]!;
    answer(g, "a", right.name);
    const view = hostView(g, content, room(0));
    expect(view.raise!.jumps).toBeNull();
    expect(view.players.map((p) => p.status)).toEqual(["done", "thinking"]);
    expect(JSON.stringify(view)).not.toContain(right.name);
  });
});

describe("any contest at all", () => {
  type Move = "right" | "wrong" | "again" | "nothing";
  const moves = fc.array(fc.array(fc.constantFrom<Move>("right", "right", "wrong", "again", "nothing"), { maxLength: 4 }), {
    minLength: 15,
    maxLength: 15,
  });

  it("keeps the points at or under 1 200, the misses at three and the heights in order", () => {
    fc.assert(
      fc.property(moves, fc.integer({ min: 1, max: 1000 }), (script, seed) => {
        const ids = ["a", "b", "c"];
        const g = contest(ids, {}, seed);
        const before = new Map(ids.map((id) => [id, g.players.get(id)!.score]));
        const said = new Map<string, string[]>(ids.map((id) => [id, []]));
        const accepted = new Map<string, string[]>(ids.map((id) => [id, []]));
        const contenders = g.round!.raise!.contenders;
        let now = 0;
        G.next(g, content, now);
        for (let level = 0; level < 5 && phase(g) === "answering"; level++) {
          const { over, under } = names(g);
          ids.forEach((id, i) => {
            for (const move of script[level * 3 + i]!) {
              if (phase(g) !== "answering") break;
              const mine = said.get(id)!;
              const name = move === "right" ? over.find((e) => !mine.includes(e.name))!.name
                : move === "wrong" ? (under.find((e) => !mine.includes(e.name))?.name ?? "xyzzy")
                : move === "again" ? mine.at(0)
                : undefined;
              if (!name) continue;
              const reply = answer(g, id, name, now);
              if (reply.kind === "accepted") accepted.get(id)!.push(reply.name);
              if (reply.kind === "accepted" || reply.kind === "rejected") mine.push(name);
              if (move === "again") expect(["used", "repeat", "closed"]).toContain(reply.kind);
            }
          });
          now += RAISE_ANSWER_MS;
          // If everyone has answered the jumps are on already.
          if (phase(g) === "answering") G.tick(g, content, now);
          expect(phase(g)).toBe("reveal");
          now += RAISE_JUMP_MS;
          G.tick(g, content, now);
        }
        expect(phase(g)).toBe("scoreboard");
        for (const id of ids) {
          const c = contenders.get(id)!;
          const gained = g.players.get(id)!.score - before.get(id)!;
          expect(c.misses).toBeLessThanOrEqual(3);
          expect(gained).toBe(raisePoints(c.cleared));
          expect(gained).toBeLessThanOrEqual(1200);
          expect(accepted.get(id)).toHaveLength(c.cleared);
          expect(new Set(accepted.get(id)).size).toBe(c.cleared);
          // Whoever did not finish dropped out at the first height they did not clear.
          if (c.cleared < 5) expect(c.outAt).toBe(c.cleared);
          else expect(c.outAt).toBeNull();
        }
      }),
      { numRuns: 120 },
    );
  });
});
