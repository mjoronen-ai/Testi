/**
 * The game as an explicit state machine:
 * lobby → question → answering → reveal → scoreboard → (next question) → podium.
 *
 * With practice on, a tutorial (intro) and one round without points come first; its reveal
 * leads straight to the first real question.
 *
 * No clock, no network: every function that depends on time takes `now` (ms).
 */
import type { Avatar } from "../../shared/avatar.ts";
import type { Question } from "../../shared/data.ts";
import { DEFAULT_SETTINGS, type Phase, type Settings, type SubmitReply } from "../../shared/protocol.ts";
import { revealTimeline } from "../../shared/reveal.ts";
import type { Content } from "./content.ts";
import { recognize, type MatchIndex, type Recognition } from "./match.ts";
import { createRng, pick } from "./random.ts";
import { MAX_REJECTIONS, scoreRound, type PlayerScore } from "./scoring.ts";
import { barKey, drawBar, fairBars, metricOf, qualifiers, qualify } from "./threshold.ts";

export const QUESTION_MS = 4000;
export const INTRO_MS = 20_000;
export const EXTEND_MS = 15_000;
/** Extra time, after the deadline, only for confirming a suggested spelling. */
export const CONFIRM_GRACE_MS = 6000;
export const MAX_PLAYERS = 50;

export const TRANSITIONS: Record<Phase, readonly Phase[]> = {
  lobby: ["intro", "question"],
  intro: ["question", "lobby"],
  question: ["answering", "question", "lobby"],
  answering: ["reveal", "question", "lobby"],
  // Straight to a question only after the practice round.
  reveal: ["scoreboard", "question", "lobby"],
  scoreboard: ["question", "podium", "lobby"],
  podium: ["intro", "question", "lobby"],
};

export interface Player {
  id: string;
  name: string;
  avatar: Avatar;
  connected: boolean;
  score: number;
}

export interface Answer {
  accepted: { entityId: string; value: number; actual: number; elapsedMs: number } | null;
  rejected: { entityId: string; actual: number; elapsedMs: number }[];
  /** Waiting for "did you mean". The time of the first submission is what counts. */
  pending: { options: string[]; series: boolean; elapsedMs: number; text: string } | null;
  out: boolean;
}

export interface Unrecognized {
  id: number;
  playerId: string;
  text: string;
  elapsedMs: number;
}

export interface Round {
  id: number;
  /** 0 for the practice round. */
  number: number;
  practice: boolean;
  question: Question;
  bar: number;
  double: boolean;
  /** When answering opened, pushed forward by pauses. */
  startedAt: number;
  extraMs: number;
  answers: Map<string, Answer>;
  unrecognized: Unrecognized[];
  unrecognizedSeq: number;
  scores: Map<string, PlayerScore>;
  /** Whether `scores` have been added to the players' totals. */
  applied: boolean;
  totalsBefore: Map<string, number>;
  revealStartedAt: number;
}

export interface Game {
  phase: Phase;
  settings: Settings;
  players: Map<string, Player>;
  round: Round | null;
  history: Round[];
  roundSeq: number;
  /** When the current timed phase ends; null when nothing is counting down. */
  deadline: number | null;
  /** Milliseconds that were left when paused. */
  pausedMs: number | null;
  pausedAt: number;
  revealDone: boolean;
  lastCall: boolean;
  usedQuestions: Set<string>;
  usedBars: Set<string>;
  seed: number;
  introStartedAt: number;
}

export function createGame(seed: number, settings: Settings = DEFAULT_SETTINGS): Game {
  return {
    phase: "lobby",
    settings: { ...settings },
    players: new Map(),
    round: null,
    history: [],
    roundSeq: 0,
    deadline: null,
    pausedMs: null,
    pausedAt: 0,
    revealDone: false,
    lastCall: false,
    usedQuestions: new Set(),
    usedBars: new Set(),
    seed,
    introStartedAt: 0,
  };
}

function goto(game: Game, phase: Phase) {
  if (!TRANSITIONS[game.phase].includes(phase)) throw new Error(`illegal transition ${game.phase} → ${phase}`);
  game.phase = phase;
  game.deadline = null;
  game.pausedMs = null;
  game.revealDone = false;
  game.lastCall = false;
}

/* ---------- players ---------- */

const sameName = (a: string, b: string) => a.toLocaleLowerCase("fi") === b.toLocaleLowerCase("fi");

export const nameTaken = (game: Game, name: string, exceptId?: string) =>
  [...game.players.values()].some((p) => p.id !== exceptId && sameName(p.name, name));

export function addPlayer(game: Game, id: string, name: string, avatar: Avatar): "ok" | "full" | "name-taken" {
  if (game.players.size >= MAX_PLAYERS) return "full";
  if (nameTaken(game, name)) return "name-taken";
  game.players.set(id, { id, name, avatar, connected: true, score: 0 });
  return "ok";
}

/** Names and characters can be changed in the lobby only. */
export function updateProfile(game: Game, id: string, name: string, avatar: Avatar): "ok" | "name-taken" | "closed" {
  const player = game.players.get(id);
  if (!player || game.phase !== "lobby") return "closed";
  if (nameTaken(game, name, id)) return "name-taken";
  player.name = name;
  player.avatar = avatar;
  return "ok";
}

export function removePlayer(game: Game, content: Content, id: string, now: number) {
  game.players.delete(id);
  const round = game.round;
  if (round) {
    round.answers.delete(id);
    round.scores.delete(id);
    round.unrecognized = round.unrecognized.filter((u) => u.playerId !== id);
  }
  finishIfAllDone(game, content, now);
}

export function setConnected(game: Game, content: Content, id: string, connected: boolean, now: number) {
  const player = game.players.get(id);
  if (!player) return;
  player.connected = connected;
  if (!connected) finishIfAllDone(game, content, now);
}

/* ---------- rounds ---------- */

export function categoriesOf(content: Content): { id: string; questions: number }[] {
  const counts = new Map<string, number>();
  for (const q of content.questions) {
    const category = content.datasets.get(q.dataset)!.dataset.category;
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return [...counts].map(([id, questions]) => ({ id, questions }));
}

function questionPool(game: Game, content: Content, difficulty: Settings["difficulty"]): Question[] {
  const { categories } = game.settings;
  let pool = content.questions.filter(
    (q) => categories.length === 0 || categories.includes(content.datasets.get(q.dataset)!.dataset.category),
  );
  if (pool.length === 0) pool = [...content.questions];
  const byDifficulty = pool.filter((q) =>
    difficulty === "easy" ? q.difficulty <= 2 : difficulty === "hard" ? q.difficulty >= 2 : true,
  );
  if (byDifficulty.length > 0) pool = byDifficulty;
  // Questions without a single fair bar at this difficulty are left out, unless that leaves
  // nothing: a game must always have something to ask.
  const fair = (list: readonly Question[]) =>
    list.filter((q) => fairBars(content.datasets.get(q.dataset)!.dataset, q, difficulty).length > 0);
  for (const list of [fair(pool), fair(content.questions)]) if (list.length > 0) return list;
  return pool;
}

/**
 * Picks a question that has not been used, preferring another dataset than the last one and
 * the datasets used least, so that one big dataset does not fill the whole game.
 */
function drawQuestion(game: Game, content: Content, practice: boolean): { question: Question; bar: number } {
  const rng = createRng(game.seed);
  const difficulty = practice ? "easy" : game.settings.difficulty;
  let pool = questionPool(game, content, difficulty);
  if (practice) {
    // The simplest kind there is: clearing a bar, with the easiest questions.
    for (const simpler of [(q: Question) => q.difficulty === 1, (q: Question) => q.direction === "min"]) {
      const narrowed = pool.filter(simpler);
      if (narrowed.length > 0) pool = narrowed;
    }
  }
  let fresh = pool.filter((q) => !game.usedQuestions.has(q.id));
  if (fresh.length === 0) {
    for (const q of pool) game.usedQuestions.delete(q.id);
    fresh = pool;
  }
  const uses = new Map<string, number>();
  for (const id of game.usedQuestions) {
    const dataset = content.questions.find((q) => q.id === id)?.dataset;
    if (dataset) uses.set(dataset, (uses.get(dataset) ?? 0) + 1);
  }
  const last = game.round?.question.dataset;
  const others = fresh.filter((q) => q.dataset !== last);
  const candidates = others.length > 0 ? others : fresh;
  const datasetIds = [...new Set(candidates.map((q) => q.dataset))];
  const fewest = Math.min(...datasetIds.map((id) => uses.get(id) ?? 0));
  const dataset = pick(datasetIds.filter((id) => (uses.get(id) ?? 0) === fewest), rng);
  const question = pick(candidates.filter((q) => q.dataset === dataset), rng);
  const bar = drawBar(content.datasets.get(question.dataset)!.dataset, question, rng, difficulty, game.usedBars);
  game.seed = rng.seed();
  if (bar === null) throw new Error(`no bar for question ${question.id}`);
  return { question, bar };
}

/** Question number 0 is the practice round. */
function openQuestion(game: Game, content: Content, number: number, now: number) {
  const practice = number === 0;
  const { question, bar } = drawQuestion(game, content, practice);
  game.usedQuestions.add(question.id);
  game.usedBars.add(barKey(question.id, bar));
  goto(game, "question");
  game.round = {
    id: ++game.roundSeq,
    number,
    practice,
    question,
    bar,
    double: game.settings.doubleLast && number === game.settings.rounds,
    startedAt: 0,
    extraMs: 0,
    answers: new Map(),
    unrecognized: [],
    unrecognizedSeq: 0,
    scores: new Map(),
    applied: false,
    totalsBefore: new Map([...game.players.values()].map((p) => [p.id, p.score])),
    revealStartedAt: 0,
  };
  game.deadline = now + QUESTION_MS;
}

export function start(game: Game, content: Content, now: number): boolean {
  if ((game.phase !== "lobby" && game.phase !== "podium") || game.players.size === 0) return false;
  for (const p of game.players.values()) p.score = 0;
  game.history = [];
  game.round = null;
  if (game.settings.practice) {
    goto(game, "intro");
    game.introStartedAt = now;
    game.deadline = now + INTRO_MS;
  } else openQuestion(game, content, 1, now);
  return true;
}

export function toLobby(game: Game) {
  if (game.phase === "lobby") return;
  goto(game, "lobby");
  game.round = null;
  game.history = [];
  for (const p of game.players.values()) p.score = 0;
}

function openAnswering(game: Game, now: number) {
  const round = game.round!;
  goto(game, "answering");
  round.startedAt = now;
  game.deadline = now + game.settings.answerSeconds * 1000 + round.extraMs;
}

/* ---------- answering ---------- */

const emptyAnswer = (): Answer => ({ accepted: null, rejected: [], pending: null, out: false });

function answerOf(round: Round, playerId: string): Answer {
  let answer = round.answers.get(playerId);
  if (!answer) round.answers.set(playerId, (answer = emptyAnswer()));
  return answer;
}

export const isDone = (answer: Answer | undefined) => !!answer && (answer.accepted !== null || answer.out);

function finishIfAllDone(game: Game, content: Content, now: number) {
  if (game.phase !== "answering" || game.pausedMs !== null) return;
  const present = [...game.players.values()].filter((p) => p.connected);
  if (present.length === 0) return;
  const round = game.round!;
  const stillGoing = present.some((p) => {
    const a = round.answers.get(p.id);
    return !isDone(a) && (!game.lastCall || a?.pending);
  });
  if (!stillGoing) openReveal(game, content, now);
}

const indexOf = (content: Content, question: Question): MatchIndex => content.datasets.get(question.dataset)!;

const nameOf = (index: MatchIndex, entityId: string) =>
  index.dataset.entities.find((e) => e.id === entityId)!.name;

/** Tries an entity against the bar and records the outcome. */
function attempt(content: Content, round: Round, playerId: string, entityId: string, elapsedMs: number): SubmitReply {
  const index = indexOf(content, round.question);
  const entity = index.dataset.entities.find((e) => e.id === entityId)!;
  const metric = metricOf(index.dataset, round.question.metric);
  const q = qualify(entity, metric, round.question.direction, round.bar);
  if (!q) return { kind: "noData", name: entity.name };

  const answer = answerOf(round, playerId);
  answer.pending = null;
  if (q.ok) {
    answer.accepted = { entityId, value: q.scored, actual: q.actual, elapsedMs };
    return { kind: "accepted", name: entity.name };
  }
  if (answer.rejected.some((r) => r.entityId === entityId)) return { kind: "repeat", name: entity.name };
  answer.rejected.push({ entityId, actual: q.actual, elapsedMs });
  answer.out = answer.rejected.length >= MAX_REJECTIONS;
  return {
    kind: "rejected",
    name: entity.name,
    direction: round.question.direction,
    attemptsLeft: MAX_REJECTIONS - answer.rejected.length,
  };
}

/** Keeps a few texts per player for the host to match by hand during the reveal. */
function remember(round: Round, playerId: string, text: string, elapsedMs: number) {
  if (round.unrecognized.filter((u) => u.playerId === playerId).length >= 5) return;
  round.unrecognized.push({ id: ++round.unrecognizedSeq + round.id * 1000, playerId, text, elapsedMs });
}

/** The current answering round, if `roundId` is it and this player may still act. */
function openRound(game: Game, roundId: number, playerId: string): Round | null {
  const round = game.round;
  if (game.phase !== "answering" || game.pausedMs !== null || !round || round.id !== roundId) return null;
  if (!game.players.has(playerId) || isDone(round.answers.get(playerId))) return null;
  return round;
}

export function submit(
  game: Game,
  content: Content,
  playerId: string,
  roundId: number,
  text: string,
  now: number,
): SubmitReply {
  const round = openRound(game, roundId, playerId);
  if (!round || game.lastCall || now > game.deadline!) return { kind: "closed" };
  const elapsedMs = Math.max(0, now - round.startedAt);
  const answer = answerOf(round, playerId);
  answer.pending = null;

  const own = indexOf(content, round.question);
  const others = [...content.datasets.values()].filter((d) => d !== own);
  const found: Recognition = recognize(text, own, others);

  switch (found.kind) {
    case "match": {
      const reply = attempt(content, round, playerId, found.entityId, elapsedMs);
      finishIfAllDone(game, content, now);
      return reply;
    }
    case "ambiguous":
    case "suggest": {
      const series = found.series ?? false;
      answer.pending = { options: found.entityIds, series, elapsedMs, text };
      return { kind: "confirm", series, options: found.entityIds.map((id) => ({ id, name: nameOf(own, id) })) };
    }
    case "otherDataset": {
      remember(round, playerId, text, elapsedMs);
      // EU members are all countries, so "a country and an EU country" says nothing extra.
      const country = found.found.some((f) => f.datasetId === "countries");
      const hits = found.found.filter((f) => !(country && f.datasetId === "eu-members"));
      const first = hits[0]!;
      return {
        kind: "otherDataset",
        name: nameOf(content.datasets.get(first.datasetId)!, first.entityId),
        as: hits.map((f) => content.datasets.get(f.datasetId)!.dataset.noun.as),
        wanted: own.dataset.noun.wanted,
      };
    }
    case "excluded":
      return { kind: "excluded", name: found.name, reason: found.reason };
    case "none":
      remember(round, playerId, text, elapsedMs);
      return { kind: "notFound" };
  }
}

/** Answer to "did you mean". `entityId` null means "no, let me retype". */
export function confirm(
  game: Game,
  content: Content,
  playerId: string,
  roundId: number,
  entityId: string | null,
  now: number,
): SubmitReply {
  const round = openRound(game, roundId, playerId);
  const pending = round?.answers.get(playerId)?.pending;
  if (!round || !pending) return { kind: "closed" };
  if (entityId === null || !pending.options.includes(entityId)) {
    round.answers.get(playerId)!.pending = null;
    remember(round, playerId, pending.text, pending.elapsedMs);
    finishIfAllDone(game, content, now);
    return { kind: "declined" };
  }
  const reply = attempt(content, round, playerId, entityId, pending.elapsedMs);
  finishIfAllDone(game, content, now);
  return reply;
}

/* ---------- reveal ---------- */

export function computeScores(game: Game, content: Content, round: Round): Map<string, PlayerScore> {
  const index = indexOf(content, round.question);
  const metric = metricOf(index.dataset, round.question.metric);
  const answers = [...round.answers].flatMap(([playerId, a]) =>
    a.accepted
      ? [{ playerId, value: a.accepted.value, elapsedMs: a.accepted.elapsedMs, rejections: a.rejected.length }]
      : [],
  );
  // The reference scale is what truly clears the bar; an answer that got the benefit of the
  // doubt is scored at the bar, and then it is the best one there is.
  const valid = [
    ...qualifiers(index.dataset, metric, round.question.direction, round.bar)
      .filter((x) => !x.q.benefit)
      .map((x) => x.q.scored),
    ...answers.map((a) => a.value),
  ];
  const scores = scoreRound(answers, {
    scale: metric.scale,
    direction: round.question.direction,
    valid,
    answerMs: game.settings.answerSeconds * 1000,
    double: round.double,
  });
  return new Map(scores.map((s) => [s.playerId, s]));
}

export function revealCounts(round: Round): { rejected: number; groups: number } {
  const rejected = new Set<string>();
  const accepted = new Set<string>();
  for (const a of round.answers.values()) {
    for (const r of a.rejected) rejected.add(r.entityId);
    if (a.accepted) accepted.add(a.accepted.entityId);
  }
  return { rejected: rejected.size, groups: accepted.size };
}

function openReveal(game: Game, content: Content, now: number) {
  const round = game.round!;
  goto(game, "reveal");
  round.scores = computeScores(game, content, round);
  round.revealStartedAt = now;
  const { rejected, groups } = revealCounts(round);
  game.deadline = now + revealTimeline(rejected, groups).outroAt;
}

/** Adds a round's points to the totals, or takes them back. Practice never counts. */
function addScores(game: Game, round: Round, sign: 1 | -1) {
  if (round.practice) return;
  for (const [id, score] of round.scores) {
    const player = game.players.get(id);
    if (player) player.score += sign * score.total;
  }
}

function finishReveal(game: Game) {
  const round = game.round!;
  game.revealDone = true;
  game.deadline = null;
  game.pausedMs = null;
  if (!round.applied) {
    addScores(game, round, 1);
    round.applied = true;
  }
}

/** The host says that an unrecognised text meant this entity; the round is rescored. */
export function merge(game: Game, content: Content, unrecognizedId: number, entityId: string): boolean {
  const round = game.round;
  if (game.phase !== "reveal" || !round) return false;
  const item = round.unrecognized.find((u) => u.id === unrecognizedId);
  if (!item || !indexOf(content, round.question).dataset.entities.some((e) => e.id === entityId)) return false;
  round.unrecognized = round.unrecognized.filter((u) => u !== item);
  const answer = answerOf(round, item.playerId);
  // An accepted answer stays: only one answer per player counts.
  if (answer.accepted) return true;
  const reply = attempt(content, round, item.playerId, entityId, item.elapsedMs);
  if (reply.kind === "accepted") {
    // Had it been recognised at once, later tries would never have been made.
    answer.rejected = answer.rejected.filter((r) => r.elapsedMs < item.elapsedMs);
    answer.out = false;
  }
  if (round.applied) addScores(game, round, -1);
  round.scores = computeScores(game, content, round);
  if (round.applied) addScores(game, round, 1);
  return true;
}

/* ---------- host controls and time ---------- */

/** The host's space bar: move on to whatever comes next. */
export function next(game: Game, content: Content, now: number) {
  if (game.pausedMs !== null) return resume(game, now);
  switch (game.phase) {
    case "intro":
      return openQuestion(game, content, 0, now);
    case "question":
      return openAnswering(game, now);
    case "answering":
      return openReveal(game, content, now);
    case "reveal":
      if (!game.revealDone) return finishReveal(game);
      if (game.round!.practice) return openQuestion(game, content, 1, now);
      game.history.push(game.round!);
      return goto(game, "scoreboard");
    case "scoreboard":
      if (game.round!.number >= game.settings.rounds) {
        goto(game, "podium");
        // A rematch with the same people needs no lesson.
        game.settings = { ...game.settings, practice: false };
        return;
      }
      return openQuestion(game, content, game.round!.number + 1, now);
    case "lobby":
    case "podium":
      start(game, content, now);
      return;
  }
}

export function pause(game: Game, now: number) {
  if (game.pausedMs !== null || game.deadline === null) return;
  game.pausedMs = Math.max(0, game.deadline - now);
  game.pausedAt = now;
  game.deadline = null;
}

export function resume(game: Game, now: number) {
  if (game.pausedMs === null) return;
  const paused = now - game.pausedAt;
  game.deadline = now + game.pausedMs;
  game.pausedMs = null;
  if (game.phase === "intro") game.introStartedAt += paused;
  if (game.round) {
    if (game.phase === "answering") game.round.startedAt += paused;
    if (game.phase === "reveal") game.round.revealStartedAt += paused;
  }
}

export function extend(game: Game) {
  if (game.phase === "question") game.round!.extraMs += EXTEND_MS;
  if (game.phase !== "answering" || game.lastCall) return;
  if (game.pausedMs !== null) game.pausedMs += EXTEND_MS;
  else game.deadline! += EXTEND_MS;
}

export function skip(game: Game, content: Content, now: number) {
  if (game.phase !== "question" && game.phase !== "answering") return;
  openQuestion(game, content, game.round!.number, now);
}

/** Call when `game.deadline` has passed. */
export function tick(game: Game, content: Content, now: number) {
  if (game.deadline === null || now < game.deadline) return;
  switch (game.phase) {
    case "intro":
      return openQuestion(game, content, 0, now);
    case "question":
      return openAnswering(game, now);
    case "answering": {
      const waiting = [...game.round!.answers].some(([id, a]) => a.pending && game.players.get(id)?.connected);
      if (waiting && !game.lastCall) {
        game.lastCall = true;
        game.deadline = now + CONFIRM_GRACE_MS;
        return;
      }
      return openReveal(game, content, now);
    }
    case "reveal":
      return finishReveal(game);
    default:
      game.deadline = null;
  }
}
