/**
 * The game as an explicit state machine:
 * lobby → topic → question → answering → reveal → scoreboard → (next topic) → podium.
 *
 * With practice on, a tutorial (intro) and one round without points come first; its reveal
 * leads straight to the first real topic.
 *
 * No clock, no network: every function that depends on time takes `now` (ms).
 */
import type { Avatar } from "../../shared/avatar.ts";
import type { Question, RaiseQuestion } from "../../shared/data.ts";
import { DEFAULT_SETTINGS, type Phase, type Settings, type SubmitReply } from "../../shared/protocol.ts";
import { RAISE_ANSWER_MS, RAISE_INTRO_MS, RAISE_JUMP_MS, revealTimeline } from "../../shared/reveal.ts";
import type { Content } from "./content.ts";
import { recognize, type MatchIndex, type Recognition } from "./match.ts";
import { createRng, pick } from "./random.ts";
import { newContender, RAISE_LEVELS, RAISE_MISSES, raisePoints, raiseRoundFor, type Raise } from "./raise.ts";
import { MAX_REJECTIONS, scoreRound, type PlayerScore } from "./scoring.ts";
import { chooserFor, drawTopics } from "./topic.ts";
import { barKey, drawBar, fairBars, metricOf, qualifiers, qualify } from "./threshold.ts";

export const QUESTION_MS = 4000;
export const TOPIC_CHOOSE_MS = 8000;
/** The topic is shown this long, and this is the window for the golden jump. */
export const TOPIC_SHOW_MS = 4000;
export const INTRO_MS = 20_000;
export const EXTEND_MS = 15_000;
/** Extra time, after the deadline, only for confirming a suggested spelling. */
export const CONFIRM_GRACE_MS = 6000;
export const MAX_PLAYERS = 50;

export const TRANSITIONS: Record<Phase, readonly Phase[]> = {
  lobby: ["intro", "topic"],
  intro: ["question", "lobby"],
  topic: ["question", "lobby"],
  question: ["answering", "question", "lobby"],
  answering: ["reveal", "question", "lobby"],
  // Straight to the next topic only after the practice round, and back to answering for the
  // next height of the raise contest.
  reveal: ["scoreboard", "topic", "answering", "lobby"],
  // The raise contest has no topic to choose: it starts at its question.
  scoreboard: ["topic", "question", "podium", "lobby"],
  podium: ["intro", "topic", "lobby"],
};

export interface Player {
  id: string;
  name: string;
  avatar: Avatar;
  connected: boolean;
  score: number;
  /** The golden jump is there once a game. */
  goldenUsed: boolean;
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

/** The moment before a question: its subject is picked, and golden jumps are called. */
export interface Topic {
  /** The round it leads to. */
  number: number;
  options: string[];
  chooserId: string | null;
  /** Null while it is being chosen. */
  category: string | null;
  golden: Set<string>;
}

export interface Round {
  id: number;
  /** 0 for the practice round. */
  number: number;
  practice: boolean;
  question: Question;
  bar: number;
  double: boolean;
  /** The topic the question was drawn from; null in the practice round. */
  category: string | null;
  /** Whose points are doubled by their golden jump. */
  golden: Set<string>;
  /** Set when this round is the raise contest; `bar` and `answers` are then those of one height. */
  raise: Raise | null;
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
  usedRaises: Set<string>;
  seed: number;
  introStartedAt: number;
  topic: Topic | null;
  /** Who chose a topic last, so that nobody chooses twice in a row. */
  lastChooser: string | null;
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
    usedRaises: new Set(),
    seed,
    introStartedAt: 0,
    topic: null,
    lastChooser: null,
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
  game.players.set(id, { id, name, avatar, connected: true, score: 0, goldenUsed: false });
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
    round.golden.delete(id);
    round.raise?.contenders.delete(id);
  }
  game.topic?.golden.delete(id);
  if (game.phase === "topic" && game.topic!.chooserId === id && game.topic!.category === null) drawTopic(game, now);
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

const categoryOf = (content: Content, question: Question) => content.datasets.get(question.dataset)!.dataset.category;

function questionPool(game: Game, content: Content, difficulty: Settings["difficulty"]): Question[] {
  const { categories } = game.settings;
  let pool = content.questions.filter((q) => categories.length === 0 || categories.includes(categoryOf(content, q)));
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
function drawQuestion(game: Game, content: Content, practice: boolean, category: string | null): { question: Question; bar: number } {
  const rng = createRng(game.seed);
  const difficulty = practice ? "easy" : game.settings.difficulty;
  let pool = questionPool(game, content, difficulty);
  const inTopic = category === null ? [] : pool.filter((q) => categoryOf(content, q) === category);
  if (inTopic.length > 0) pool = inTopic;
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

export const isDouble = (settings: Settings, number: number) => settings.doubleLast && number === settings.rounds;
/** The last round in which a golden jump can still be used. */
export const lastGoldenRound = (settings: Settings) => (settings.doubleLast ? settings.rounds - 1 : settings.rounds);

/** Question number 0 is the practice round. */
function openQuestion(
  game: Game,
  content: Content,
  number: number,
  now: number,
  { category, golden }: { category: string | null; golden: Set<string> },
) {
  const practice = number === 0;
  const { question, bar } = drawQuestion(game, content, practice, category);
  game.usedQuestions.add(question.id);
  game.usedBars.add(barKey(question.id, bar));
  goto(game, "question");
  game.topic = null;
  for (const id of golden) game.players.get(id)!.goldenUsed = true;
  game.round = {
    id: ++game.roundSeq,
    number,
    practice,
    question,
    bar,
    double: isDouble(game.settings, number),
    category,
    golden,
    raise: null,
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

/* ---------- the topic ---------- */

function openTopic(game: Game, content: Content, number: number, now: number) {
  const rng = createRng(game.seed);
  const pool = questionPool(game, content, game.settings.difficulty);
  const topics = (list: Question[]) => [...new Set(list.map((q) => categoryOf(content, q)))];
  const options = drawTopics(
    topics(pool),
    new Set(topics(pool.filter((q) => !game.usedQuestions.has(q.id)))),
    game.round?.category ?? null,
    rng,
  );
  // The game draws the first topic itself, and there is nothing to choose from one.
  const chooserId =
    game.history.length > 0 && options.length > 1 ? chooserFor([...game.players.values()], game.lastChooser, rng) : null;
  const category = chooserId === null ? pick(options, rng) : null;
  game.seed = rng.seed();
  goto(game, "topic");
  game.topic = { number, options, chooserId, category, golden: new Set() };
  game.lastChooser = chooserId;
  game.deadline = now + (category === null ? TOPIC_CHOOSE_MS : TOPIC_SHOW_MS);
}

function showTopic(game: Game, category: string, now: number) {
  game.topic!.category = category;
  if (game.pausedMs !== null) game.pausedMs = TOPIC_SHOW_MS;
  else game.deadline = now + TOPIC_SHOW_MS;
}

/** Nobody chose in time, or the chooser left. */
function drawTopic(game: Game, now: number) {
  const rng = createRng(game.seed);
  const category = pick(game.topic!.options, rng);
  game.seed = rng.seed();
  showTopic(game, category, now);
}

export function chooseTopic(game: Game, playerId: string, category: string, now: number): boolean {
  const { topic } = game;
  if (game.phase !== "topic" || game.pausedMs !== null || !topic) return false;
  if (topic.category !== null || topic.chooserId !== playerId || !topic.options.includes(category)) return false;
  showTopic(game, category, now);
  return true;
}

/** Whether golden jumps can be called right now: the topic is up and the round is not doubled. */
export const goldenOpen = (game: Game) =>
  game.phase === "topic" && game.pausedMs === null && game.topic!.category !== null && !isDouble(game.settings, game.topic!.number);

/** Until the window closes, a golden jump can also be taken back. */
export function setGolden(game: Game, playerId: string, on: boolean): boolean {
  const player = game.players.get(playerId);
  if (!player || player.goldenUsed || !goldenOpen(game)) return false;
  if (on) game.topic!.golden.add(playerId);
  else game.topic!.golden.delete(playerId);
  return true;
}

/** From the topic on to its question. */
function askTopic(game: Game, content: Content, now: number) {
  const { number, category, golden } = game.topic!;
  if (category === null) return drawTopic(game, now);
  openQuestion(game, content, number, now, { category, golden });
}

const PRACTICE = () => ({ category: null, golden: new Set<string>() });

/* ---------- the raise contest ---------- */

/** The contests that fit the topics chosen in the lobby. */
function raiseQuestions(game: Game, content: Content): RaiseQuestion[] {
  const { categories } = game.settings;
  return (content.raises ?? []).filter(
    (r) => categories.length === 0 || categories.includes(content.datasets.get(r.dataset)!.dataset.category),
  );
}

function openRaise(game: Game, content: Content, number: number, now: number) {
  const rng = createRng(game.seed);
  const all = raiseQuestions(game, content);
  let fresh = all.filter((r) => !game.usedRaises.has(r.id));
  if (fresh.length === 0) {
    game.usedRaises.clear();
    fresh = all.filter((r) => r.id !== game.round?.raise?.id);
    if (fresh.length === 0) fresh = all;
  }
  const chosen = pick(fresh, rng);
  game.seed = rng.seed();
  game.usedRaises.add(chosen.id);
  goto(game, "question");
  game.round = {
    id: ++game.roundSeq,
    number,
    practice: false,
    question: {
      id: chosen.id, dataset: chosen.dataset, metric: chosen.metric, direction: chosen.direction,
      difficulty: 2, thresholds: chosen.bars, text: chosen.text,
    },
    bar: chosen.bars[0]!,
    double: false,
    category: null,
    golden: new Set(),
    raise: { id: chosen.id, bars: chosen.bars, level: -1, contenders: new Map() },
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
  game.deadline = now + RAISE_INTRO_MS;
}

/** The next height. Everyone who is there when the first one opens takes part. */
function openHeight(game: Game, now: number) {
  const round = game.round!;
  const raise = round.raise!;
  goto(game, "answering");
  if (raise.level < 0) {
    for (const p of game.players.values()) if (p.connected) raise.contenders.set(p.id, newContender());
  }
  raise.level++;
  round.bar = raise.bars[raise.level]!;
  // A new id, so that nothing sent for the previous height lands on this one.
  round.id = ++game.roundSeq;
  round.answers = new Map();
  round.startedAt = now;
  game.deadline = now + RAISE_ANSWER_MS;
}

export const stillIn = (raise: Raise) => [...raise.contenders].filter(([, c]) => c.outAt === null).map(([id]) => id);

/** Time is up: whoever has not cleared the height is out, and everyone jumps. */
function openJumps(game: Game, now: number) {
  const round = game.round!;
  const raise = round.raise!;
  goto(game, "reveal");
  for (const [id, contender] of raise.contenders) {
    if (contender.outAt === null && !round.answers.get(id)?.accepted) contender.outAt = raise.level;
  }
  round.revealStartedAt = now;
  game.deadline = now + RAISE_JUMP_MS;
}

/** On to the next height, or to the results if that was the last one or nobody is left. */
function afterJumps(game: Game, now: number) {
  const round = game.round!;
  const raise = round.raise!;
  if (raise.level < RAISE_LEVELS - 1 && stillIn(raise).length > 0) return openHeight(game, now);
  round.scores = new Map(
    [...raise.contenders].map(([playerId, c]) => {
      const total = raisePoints(c.cleared);
      return [playerId, { playerId, closeness: 0, base: total, bestOfRound: 0, perfect: 0, spacing: 0, slow: 0, rejected: 0, doubled: 0, total }];
    }),
  );
  addScores(game, round, 1);
  round.applied = true;
  game.history.push(round);
  goto(game, "scoreboard");
}

export function start(game: Game, content: Content, now: number): boolean {
  if ((game.phase !== "lobby" && game.phase !== "podium") || game.players.size === 0) return false;
  resetPlayers(game);
  game.history = [];
  game.round = null;
  if (game.settings.practice) {
    goto(game, "intro");
    game.introStartedAt = now;
    game.deadline = now + INTRO_MS;
  } else openTopic(game, content, 1, now);
  return true;
}

/** A new game: no points, and everybody has their golden jump back. */
function resetPlayers(game: Game) {
  for (const p of game.players.values()) {
    p.score = 0;
    p.goldenUsed = false;
  }
  game.lastChooser = null;
}

export function toLobby(game: Game) {
  if (game.phase === "lobby") return;
  goto(game, "lobby");
  game.round = null;
  game.topic = null;
  game.history = [];
  resetPlayers(game);
}

function openAnswering(game: Game, now: number) {
  const round = game.round!;
  if (round.raise) return openHeight(game, now);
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
  const { raise, answers } = game.round!;
  if (raise) {
    // A contender whose phone has dropped gets the whole time to come back: missing it is final.
    const waiting = stillIn(raise).some((id) => !isDone(answers.get(id)) && (!game.lastCall || answers.get(id)?.pending));
    if (!waiting) openJumps(game, now);
    return;
  }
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
  if (round.raise) return attemptHeight(round.raise, answer, playerId, entity, q, elapsedMs, round.question.direction);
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

/** A try in the raise contest: no answer twice, and misses add up over the heights. */
function attemptHeight(
  raise: Raise,
  answer: Answer,
  playerId: string,
  entity: { id: string; name: string },
  q: { ok: boolean; actual: number; scored: number },
  elapsedMs: number,
  direction: Question["direction"],
): SubmitReply {
  const contender = raise.contenders.get(playerId)!;
  if (contender.used.has(entity.id)) return { kind: "used", name: entity.name };
  contender.used.add(entity.id);
  if (q.ok) {
    answer.accepted = { entityId: entity.id, value: q.scored, actual: q.actual, elapsedMs };
    contender.cleared++;
    return { kind: "accepted", name: entity.name };
  }
  answer.rejected.push({ entityId: entity.id, actual: q.actual, elapsedMs });
  contender.misses++;
  if (contender.misses >= RAISE_MISSES) {
    answer.out = true;
    contender.outAt = raise.level;
  }
  return { kind: "rejected", name: entity.name, direction, attemptsLeft: Math.max(0, RAISE_MISSES - contender.misses) };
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
  // Only those who started the contest and have not dropped out may answer.
  if (round.raise && round.raise.contenders.get(playerId)?.outAt !== null) return null;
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
      ? [{
          playerId,
          value: a.accepted.value,
          elapsedMs: a.accepted.elapsedMs,
          rejections: a.rejected.length,
          golden: round.golden.has(playerId),
        }]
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
  if (round.raise) return openJumps(game, now);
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
  // The contest's heights are over in seconds; there is nothing to rescore by hand.
  if (game.phase !== "reveal" || !round || round.raise) return false;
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
      return openQuestion(game, content, 0, now, PRACTICE());
    case "topic":
      return askTopic(game, content, now);
    case "question":
      return openAnswering(game, now);
    case "answering":
      return openReveal(game, content, now);
    case "reveal":
      if (game.round!.raise) return afterJumps(game, now);
      if (!game.revealDone) return finishReveal(game);
      if (game.round!.practice) return openTopic(game, content, 1, now);
      game.history.push(game.round!);
      return goto(game, "scoreboard");
    case "scoreboard":
      if (game.round!.number >= game.settings.rounds) {
        goto(game, "podium");
        // A rematch with the same people needs no lesson.
        game.settings = { ...game.settings, practice: false };
        return;
      }
      return nextRound(game, content, game.round!.number + 1, now);
    case "lobby":
    case "podium":
      start(game, content, now);
      return;
  }
}

/** The middle of a long game is the raise contest; every other round starts with its topic. */
function nextRound(game: Game, content: Content, number: number, now: number) {
  const contest = number === raiseRoundFor(game.settings.rounds) && raiseQuestions(game, content).length > 0;
  return contest ? openRaise(game, content, number, now) : openTopic(game, content, number, now);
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
  const { number, category, golden, raise } = game.round!;
  // Skipping in the contest starts it over with another question.
  if (raise) return openRaise(game, content, number, now);
  // Another question on the same topic, if it has one left.
  const left = questionPool(game, content, game.settings.difficulty)
    .some((q) => categoryOf(content, q) === category && !game.usedQuestions.has(q.id));
  openQuestion(game, content, number, now, { category: left ? category : null, golden });
}

/** Call when `game.deadline` has passed. */
export function tick(game: Game, content: Content, now: number) {
  if (game.deadline === null || now < game.deadline) return;
  switch (game.phase) {
    case "intro":
      return openQuestion(game, content, 0, now, PRACTICE());
    case "topic":
      return askTopic(game, content, now);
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
      return game.round!.raise ? afterJumps(game, now) : finishReveal(game);
    default:
      game.deadline = null;
  }
}
