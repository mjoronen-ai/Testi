import { describe, expect, it } from "vitest";
import { randomAvatar } from "../../shared/avatar.ts";
import { awards, deal } from "../../server/core/awards.ts";
import { DEFAULT_SETTINGS, type Award, type AwardId } from "../../shared/protocol.ts";
import * as G from "../../server/core/game.ts";
import { createRng } from "../../server/core/random.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const content = loadContent();
const avatar = randomAvatar(createRng(3));

/** A game in the answering phase of the area question, players a, b, c. */
const noPractice = { ...DEFAULT_SETTINGS, practice: false };

function setup(players = ["a", "b", "c"]) {
  const game = G.createGame(42, noPractice);
  for (const id of players) G.addPlayer(game, id, id.toUpperCase(), avatar);
  G.start(game, content, 0);
  G.next(game, content, 0); // past the topic
  force(game);
  G.tick(game, content, G.QUESTION_MS);
  return { game, t0: G.QUESTION_MS };
}

function force(game: G.Game, id = "area-classic", bar = 350_000) {
  game.round!.question = content.questions.find((q) => q.id === id)!;
  game.round!.bar = bar;
}

const say = (game: G.Game, player: string, text: string, now: number) =>
  G.submit(game, content, player, game.round!.id, text, now);

describe("state machine", () => {
  it("walks through a whole game", () => {
    const game = G.createGame(1, { ...noPractice, rounds: 5, answerSeconds: 20 });
    G.addPlayer(game, "a", "Aino", avatar);
    let now = 0;
    expect(G.start(game, content, now)).toBe(true);
    const questions: string[] = [];
    for (let round = 1; round <= 5; round++) {
      expect(game.phase).toBe("topic");
      // The one player chooses every other time; left alone, the game draws.
      while (game.phase === "topic") G.tick(game, content, (now += G.TOPIC_CHOOSE_MS));
      expect(game.phase).toBe("question");
      expect(game.round!.number).toBe(round);
      expect(game.round!.double).toBe(round === 5);
      questions.push(game.round!.question.id);
      G.tick(game, content, (now += G.QUESTION_MS));
      expect(game.phase).toBe("answering");
      G.tick(game, content, (now += 20_000));
      expect(game.phase).toBe("reveal");
      G.tick(game, content, (now += 15_000));
      expect(game.revealDone).toBe(true);
      G.next(game, content, now);
      expect(game.phase).toBe("scoreboard");
      G.next(game, content, now);
    }
    expect(game.phase).toBe("podium");
    expect(new Set(questions).size).toBe(5);
    expect(G.start(game, content, now)).toBe(true);
    expect(game.phase).toBe("topic");
    expect(game.topic!.number).toBe(1);
  });

  it("allows only the listed transitions", () => {
    expect(G.TRANSITIONS.lobby).toEqual(["intro", "topic"]);
    expect(G.TRANSITIONS.answering).not.toContain("scoreboard");
  });

  it("does not start without players", () => {
    expect(G.start(G.createGame(1), content, 0)).toBe(false);
  });
});

describe("answering", () => {
  it("locks an accepted answer and ends when everyone is done", () => {
    const { game, t0 } = setup(["a", "b"]);
    expect(say(game, "a", "Saksa", t0 + 6000)).toEqual({ kind: "accepted", name: "Saksa" });
    expect(say(game, "a", "Japani", t0 + 7000)).toEqual({ kind: "closed" });
    expect(game.phase).toBe("answering");
    say(game, "b", "Ranska", t0 + 8000);
    expect(game.phase).toBe("reveal");
    expect(game.round!.scores.get("a")!.total).toBe(1200);
    expect(game.players.get("a")!.score).toBe(0);
    G.next(game, content, t0 + 9000);
    expect(game.players.get("a")!.score).toBe(1200);
  });

  it("costs 20 % per rejection and ends the round at the third", () => {
    const { game, t0 } = setup(["a", "b"]);
    expect(say(game, "a", "Suomi", t0 + 1000)).toMatchObject({ kind: "rejected", name: "Suomi", attemptsLeft: 2 });
    expect(say(game, "a", "Suomi", t0 + 1500)).toEqual({ kind: "repeat", name: "Suomi" });
    expect(say(game, "a", "Norja", t0 + 2000)).toMatchObject({ attemptsLeft: 1 });
    expect(say(game, "a", "Viro", t0 + 2500)).toMatchObject({ attemptsLeft: 0 });
    expect(say(game, "a", "Saksa", t0 + 3000)).toEqual({ kind: "closed" });
    expect(game.round!.answers.get("a")!.out).toBe(true);
  });

  it("confirms a suggestion at the time of the first submission", () => {
    const { game, t0 } = setup(["a", "b"]);
    const reply = say(game, "a", "Saska", t0 + 6000);
    expect(reply).toMatchObject({ kind: "confirm" });
    if (reply.kind !== "confirm") return;
    expect(reply.options.map((o) => o.name)).toEqual(["Saksa"]);
    expect(G.confirm(game, content, "a", game.round!.id, reply.options[0]!.id, t0 + 30_000)).toMatchObject({
      kind: "accepted",
    });
    expect(game.round!.answers.get("a")!.accepted!.elapsedMs).toBe(6000);
  });

  it("gives a last call for confirming when time runs out", () => {
    const { game, t0 } = setup(["a", "b"]);
    const reply = say(game, "a", "Saska", t0 + 39_500);
    G.tick(game, content, t0 + 40_000);
    expect(game.phase).toBe("answering");
    expect(game.lastCall).toBe(true);
    expect(say(game, "b", "Saksa", t0 + 40_100)).toEqual({ kind: "closed" });
    if (reply.kind !== "confirm") throw new Error("expected a suggestion");
    G.confirm(game, content, "a", game.round!.id, reply.options[0]!.id, t0 + 41_000);
    expect(game.phase).toBe("reveal");
    expect(game.round!.scores.get("a")!.total).toBeGreaterThan(0);
  });

  it("keeps a declined spelling for the host", () => {
    const { game, t0 } = setup(["a", "b"]);
    say(game, "a", "Saska", t0 + 1000);
    expect(G.confirm(game, content, "a", game.round!.id, null, t0 + 2000)).toEqual({ kind: "declined" });
    expect(game.round!.unrecognized.map((u) => u.text)).toEqual(["Saska"]);
  });

  it("does not count the time the game was paused", () => {
    const { game, t0 } = setup(["a", "b"]);
    G.pause(game, t0 + 5000);
    expect(say(game, "a", "Saksa", t0 + 6000)).toEqual({ kind: "closed" });
    G.resume(game, t0 + 65_000);
    say(game, "a", "Saksa", t0 + 66_000);
    expect(game.round!.answers.get("a")!.accepted!.elapsedMs).toBe(6000);
    expect(game.deadline).toBe(t0 + 100_000);
  });

  it("adds 15 seconds", () => {
    const { game, t0 } = setup();
    G.extend(game);
    G.tick(game, content, t0 + 40_000);
    expect(game.phase).toBe("answering");
    G.tick(game, content, t0 + 55_000);
    expect(game.phase).toBe("reveal");
  });

  it("does not wait for disconnected players", () => {
    const { game, t0 } = setup();
    say(game, "a", "Saksa", t0 + 1000);
    say(game, "b", "Japani", t0 + 1000);
    G.setConnected(game, content, "c", false, t0 + 2000);
    expect(game.phase).toBe("reveal");
  });

  it("waits if nobody at all is connected", () => {
    const { game, t0 } = setup(["a"]);
    G.setConnected(game, content, "a", false, t0 + 2000);
    expect(game.phase).toBe("answering");
  });

  it("skips to a new question in the same round", () => {
    const { game, t0 } = setup();
    const id = game.round!.id;
    G.skip(game, content, t0 + 1000);
    expect(game.phase).toBe("question");
    expect(game.round!.number).toBe(1);
    expect(game.round!.id).toBe(id + 1);
    expect(G.submit(game, content, "a", id, "Saksa", t0 + 2000)).toEqual({ kind: "closed" });
  });

  it("removes a kicked player and moves on if the others are done", () => {
    const { game, t0 } = setup();
    say(game, "a", "Saksa", t0 + 1000);
    say(game, "b", "Japani", t0 + 1000);
    G.removePlayer(game, content, "c", t0 + 2000);
    expect(game.phase).toBe("reveal");
    expect(game.players.has("c")).toBe(false);
  });
});

describe("matching by hand during the reveal", () => {
  it("rescores the round", () => {
    const { game, t0 } = setup(["a", "b"]);
    expect(say(game, "a", "Tyskland", t0 + 3000)).toEqual({ kind: "notFound" });
    say(game, "b", "Japani", t0 + 4000);
    G.next(game, content, t0 + 5000);
    G.next(game, content, t0 + 6000);
    expect(game.revealDone).toBe(true);
    expect(game.players.get("b")!.score).toBe(972 + 100);
    const item = game.round!.unrecognized[0]!;
    expect(G.merge(game, content, item.id, "deu")).toBe(true);
    expect(game.players.get("a")!.score).toBe(1200);
    expect(game.players.get("b")!.score).toBe(972);
    expect(game.round!.unrecognized).toEqual([]);
  });
});

describe("names and places", () => {
  it("keeps names unique without regard to case", () => {
    const game = G.createGame(1);
    expect(G.addPlayer(game, "1", "Äiti", avatar)).toBe("ok");
    expect(G.addPlayer(game, "2", "ÄITI", avatar)).toBe("name-taken");
    expect(G.updateProfile(game, "1", "äiti", avatar)).toBe("ok");
  });

  it("holds at most fifty players", () => {
    const game = G.createGame(1);
    for (let i = 0; i < 50; i++) expect(G.addPlayer(game, `${i}`, `P${i}`, avatar)).toBe("ok");
    expect(G.addPlayer(game, "x", "X", avatar)).toBe("full");
  });
});

describe("honourable mentions", () => {
  it("names who skimmed the bar, who was fastest and who knocked it down", () => {
    const { game, t0 } = setup();
    say(game, "a", "Saksa", t0 + 9000);
    say(game, "b", "Venäjä", t0 + 1000);
    say(game, "c", "Suomi", t0 + 2000);
    say(game, "c", "Japani", t0 + 3000);
    G.next(game, content, t0 + 9500);
    G.next(game, content, t0 + 9500);
    const list = awards(game, content);
    const who = Object.fromEntries(list.map((x) => [x.id, x.playerId]));
    expect(who).toMatchObject({ skim: "a", fastest: "b", perfect: "a", knocker: "c" });
  });

  it("notices who dared to name something rarer", () => {
    const { game, t0 } = setup();
    // Kazakhstan clears the bar but is not something everybody thinks of.
    say(game, "b", "Kazakstan", t0 + 1000);
    say(game, "a", "Saksa", t0 + 2000);
    G.next(game, content, t0 + 9500);
    G.next(game, content, t0 + 9500);
    G.next(game, content, t0 + 9500);
    expect(awards(game, content).find((a) => a.id === "bold")).toMatchObject({ playerId: "b", detail: "1 ×" });
  });

  const ranking = (id: AwardId, ...players: string[]) => ({
    id,
    candidates: players.map((playerId) => ({ playerId, detail: "" })),
  });
  const winners = (list: Award[]) => Object.fromEntries(list.map((a) => [a.id, a.playerId]));

  it("spreads the awards so that one player does not take them all", () => {
    const list = deal([
      ranking("skim", "x", "a", "b"),
      ranking("fastest", "x", "c", "a"),
      ranking("perfect", "x"),
      ranking("bold", "x", "d"),
      ranking("knocker", "x", "b"),
    ]);
    expect(new Set(list.map((a) => a.playerId)).size).toBe(5);
    // The only one with a perfect answer keeps that award.
    expect(winners(list).perfect).toBe("x");
  });

  it("leaves the best in place when spreading would not help", () => {
    const list = deal([ranking("skim", "x", "y"), ranking("fastest", "y", "x"), ranking("perfect")]);
    expect(winners(list)).toEqual({ skim: "x", fastest: "y" });
  });
});
