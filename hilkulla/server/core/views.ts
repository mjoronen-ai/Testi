/**
 * What each audience is allowed to see. This is the only place that turns state into messages,
 * so "phones never get values or other people's answers before the reveal" is decided here.
 */
import { formatDifference, formatThreshold, formatValue } from "../../shared/format.ts";
import type {
  BarLine, BestAnswer, HostView, LineItem, PlayerView, QuestionView, RevealAttempt, RevealJump, RevealView, Standing,
  RaiseView, TopicView,
} from "../../shared/protocol.ts";
import { CLAP_BUILD_MS, RAISE_SEEN_MS, revealTimeline } from "../../shared/reveal.ts";
import { awards } from "./awards.ts";
import { comparison } from "./compare.ts";
import type { Content } from "./content.ts";
import { categoriesOf, goldenOpen, isDone, isDouble, lastGoldenRound, type Game, type Round } from "./game.ts";
import { resultMoments, revealOrder, showElapsed, type RevealOrder } from "./order.ts";
import { LEVEL_POINTS, RAISE_LEVELS, RAISE_MISSES, raisePoints } from "./raise.ts";
import { MAX_REJECTIONS } from "./scoring.ts";
import { metricOf, qualifiers, qualify } from "./threshold.ts";

export interface RoomInfo {
  code: string;
  join: HostView["join"];
  now: number;
}

const datasetOf = (content: Content, round: Round) => content.datasets.get(round.question.dataset)!.dataset;
const entityOf = (content: Content, round: Round, id: string) =>
  datasetOf(content, round).entities.find((e) => e.id === id)!;

function remaining(game: Game, now: number): number | null {
  if (game.pausedMs !== null) return game.pausedMs;
  return game.deadline === null ? null : Math.max(0, game.deadline - now);
}

/** Phases in which there is no question to show: the previous one is past, the next unknown. */
const BETWEEN = ["lobby", "intro", "topic", "podium"];

function topicView(game: Game): TopicView | null {
  const { topic, settings } = game;
  if (game.phase !== "topic" || !topic) return null;
  const chooser = topic.chooserId === null ? undefined : game.players.get(topic.chooserId);
  return {
    number: topic.number,
    total: settings.rounds,
    double: isDouble(settings, topic.number),
    options: topic.options,
    chooser: chooser ? { id: chooser.id, name: chooser.name, avatar: chooser.avatar } : null,
    category: topic.category,
    golden: topic.golden.size,
    lastChance: topic.number === lastGoldenRound(settings),
  };
}

/** The contest is on screen from its rules to the last jumps. */
const contest = (game: Game) =>
  game.round?.raise && ["question", "answering", "reveal"].includes(game.phase) ? game.round.raise : null;

function raiseView(game: Game, content: Content, now: number): RaiseView | null {
  const raise = contest(game);
  if (!raise) return null;
  const round = game.round!;
  const metric = metricOf(datasetOf(content, round), round.question.metric);
  const jumping = game.phase === "reveal";
  /** Who was still in when this height opened. */
  const atHeight = [...raise.contenders].filter(([, c]) => c.outAt === null || c.outAt >= raise.level);
  return {
    level: raise.level,
    bars: raise.bars.map((bar) => formatThreshold(bar, metric)),
    points: [...LEVEL_POINTS],
    contenders: [...raise.contenders].map(([id, c]) => ({ id, cleared: c.cleared, misses: c.misses, out: c.outAt !== null })),
    jumps: jumping
      ? atHeight.map(([playerId]) => {
          const a = round.answers.get(playerId);
          const last = a?.accepted ?? a?.rejected.at(-1);
          return {
            playerId,
            ok: !!a?.accepted,
            answer: last ? entityOf(content, round, last.entityId).name : null,
            value: last ? formatValue(last.actual, metric) : null,
          };
        })
      : null,
    elapsedMs: jumping ? showElapsed(game, now) : 0,
    source: { name: metric.source.name, date: metric.source.date },
    definition: metric.definition,
  };
}

function playerRaise(game: Game, content: Content, playerId: string, now: number): PlayerView["raise"] {
  const round = game.round;
  if (!round?.raise || !["question", "answering", "reveal", "scoreboard"].includes(game.phase)) return null;
  const { raise } = round;
  const level = Math.max(0, raise.level);
  const me = raise.contenders.get(playerId);
  const metric = metricOf(datasetOf(content, round), round.question.metric);
  // How a height went is not told before the jumps have been seen.
  const unseen = game.phase === "reveal" && showElapsed(game, now) < RAISE_SEEN_MS;
  const before = unseen && me ? Math.min(me.cleared, raise.level) : me?.cleared ?? 0;
  const out = me !== undefined && me.outAt !== null && !(unseen && me.outAt === raise.level && me.misses < RAISE_MISSES);
  return {
    level,
    levels: RAISE_LEVELS,
    bar: formatThreshold(raise.bars[level]!, metric),
    worth: LEVEL_POINTS[level]!,
    cleared: before,
    misses: me?.misses ?? 0,
    state: me === undefined ? (raise.level < 0 ? "in" : "watching") : out ? "out" : "in",
    seen: !unseen,
    used: [...(me?.used ?? [])].map((id) => entityOf(content, round, id).name),
    points: raisePoints(before),
  };
}

function playerTopic(game: Game, playerId: string): PlayerView["topic"] {
  const view = topicView(game);
  if (!view) return null;
  const player = game.players.get(playerId)!;
  const golden = game.topic!.golden.has(playerId) ? "armed"
    : view.double ? "off"
    : player.goldenUsed ? "used"
    : goldenOpen(game) ? "open" : "off";
  return {
    number: view.number,
    total: view.total,
    double: view.double,
    options: view.category === null && view.chooser?.id === playerId ? view.options : null,
    chooser: view.chooser?.name ?? null,
    category: view.category,
    golden,
    lastChance: view.lastChance,
  };
}

export function questionView(game: Game, content: Content): QuestionView | null {
  const round = game.round;
  if (!round) return null;
  const dataset = datasetOf(content, round);
  const metric = metricOf(dataset, round.question.metric);
  const bar = formatThreshold(round.bar, metric);
  return {
    id: round.id,
    number: round.number,
    practice: round.practice,
    total: game.settings.rounds,
    double: round.double,
    text: round.question.text.replace("{raja}", bar),
    bar,
    direction: round.question.direction,
    dataset: dataset.name,
    definition: metric.showDefinition ? metric.definition : null,
    contest: !!round.raise,
  };
}

/** Equal scores share a rank: 1, 1, 3. */
export function ranks(scores: readonly [string, number][]): Map<string, number> {
  const sorted = [...scores].sort((a, b) => b[1] - a[1]);
  const out = new Map<string, number>();
  sorted.forEach(([id, score], i) => {
    out.set(id, i > 0 && sorted[i - 1]![1] === score ? out.get(sorted[i - 1]![0])! : i + 1);
  });
  return out;
}

export function standings(game: Game): Standing[] {
  const players = [...game.players.values()];
  const now = ranks(players.map((p) => [p.id, p.score]));
  const totalsBefore = game.round?.totalsBefore;
  const before = ranks(players.map((p) => [p.id, totalsBefore?.get(p.id) ?? 0]));
  // Nobody has moved up or down before the first round.
  const first = !game.round || game.round.number === 1;
  return players
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      connected: p.connected,
      rank: now.get(p.id)!,
      change: first ? 0 : before.get(p.id)! - now.get(p.id)!,
      gained: p.score - (totalsBefore?.get(p.id) ?? 0),
    }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "fi"));
}

/** How many familiar things, and how many of the players' own, the line shows per side. */
const LINE_FAMILIAR = 3;
const LINE_EXTRA = 2;

function barLine(content: Content, round: Round, order: RevealOrder): BarLine {
  const dataset = datasetOf(content, round);
  const metric = metricOf(dataset, round.question.metric);
  const { direction } = round.question;
  const answered = new Map<string, string[]>();
  for (const g of [...order.rejected, ...order.jumps]) {
    answered.set(g.entityId, [...(answered.get(g.entityId) ?? []), ...g.playerIds]);
  }
  const all = dataset.entities.flatMap((entity) => {
    const q = qualify(entity, metric, direction, round.bar);
    return q ? [{ entity, actual: q.actual }] : [];
  });
  /** A value right on the bar stands on the side that passes. */
  const isOver = (v: number) => v > round.bar || (v === round.bar && direction === "min");
  const side = (over: boolean): LineItem[] => {
    const here = all
      .filter((x) => isOver(x.actual) === over)
      .sort((a, b) => Math.abs(a.actual - round.bar) - Math.abs(b.actual - round.bar)
        || b.entity.familiarity - a.entity.familiarity);
    const known = here.filter((x) => x.entity.familiarity === 3).slice(0, LINE_FAMILIAR);
    // The players' own answers are shown when they land among those.
    const reach = known.length < LINE_FAMILIAR ? Infinity : Math.abs(known.at(-1)!.actual - round.bar);
    const own = here
      .filter((x) => !known.includes(x) && answered.has(x.entity.id) && Math.abs(x.actual - round.bar) <= reach)
      .slice(0, LINE_EXTRA);
    return [...known, ...own]
      .sort((a, b) => b.actual - a.actual)
      .map((x) => ({
        key: x.entity.id,
        name: x.entity.name,
        value: formatValue(x.actual, metric),
        playerIds: answered.get(x.entity.id) ?? [],
      }));
  };
  return { over: side(true), under: side(false) };
}

export function revealView(game: Game, content: Content, now: number): RevealView {
  const round = game.round!;
  const dataset = datasetOf(content, round);
  const metric = metricOf(dataset, round.question.metric);
  const { direction } = round.question;
  const bar = round.bar;
  const order = revealOrder(game, content, round);

  const attempt = (entityId: string, actual: number, playerIds: string[]): RevealAttempt => {
    const name = entityOf(content, round, entityId).name;
    return {
      key: entityId,
      name,
      value: formatValue(actual, metric),
      difference: formatDifference(actual, bar, metric),
      compare: comparison(content, metric.id, actual - bar, name),
      playerIds,
    };
  };

  const jumps: RevealJump[] = order.jumps.map((g) => {
    const players = g.playerIds.map((id) => ({ id, points: round.scores.get(id)?.total ?? 0 }));
    const score = round.scores.get(players[0]!.id);
    return {
      ...attempt(g.entityId, g.actual, g.playerIds),
      players,
      clearance: 1 - (score?.closeness ?? 0),
      perfect: (score?.perfect ?? 0) > 0,
    };
  });

  const truly = qualifiers(dataset, metric, direction, bar).filter((x) => !x.q.benefit);
  const pool = truly.length > 0 ? truly : qualifiers(dataset, metric, direction, bar);
  const bestOf = (list: typeof pool) => {
    const scored = list.map((x) => x.q.scored);
    const value = direction === "min" ? Math.min(...scored) : Math.max(...scored);
    return list
      .filter((x) => x.q.scored === value)
      .sort((a, b) => b.entity.familiarity - a.entity.familiarity || a.entity.name.localeCompare(b.entity.name, "fi"));
  };
  const describe = (list: typeof pool): BestAnswer => ({
    names: list.slice(0, 3).map((x) => x.entity.name),
    more: Math.max(0, list.length - 3),
    value: formatValue(list[0]!.q.actual, metric),
    difference: formatDifference(list[0]!.q.actual, bar, metric),
  });
  const best = bestOf(pool);
  const known = pool.filter((x) => x.entity.familiarity === 3);
  // Nothing more to tell if the best possible answer is itself a familiar one.
  const familiar = best[0]!.entity.familiarity < 3 && known.length > 0 ? bestOf(known) : null;

  return {
    rejected: order.rejected.map((g) => attempt(g.entityId, g.actual, g.playerIds)),
    jumps,
    noAnswer: order.noAnswer,
    golden: [...round.golden],
    best: describe(best),
    familiar: familiar ? describe(familiar) : null,
    line: barLine(content, round, order),
    source: { name: metric.source.name, url: metric.source.url, date: metric.source.date },
    definition: metric.definition,
    elapsedMs: showElapsed(game, now),
    done: game.revealDone,
  };
}

/** What a phone may know about its own round so far. */
function resultOf(game: Game, content: Content, playerId: string, now: number): PlayerView["result"] {
  const round = game.round;
  if (!round || round.raise || (game.phase !== "reveal" && game.phase !== "scoreboard")) return null;
  const final = game.phase === "scoreboard" || game.revealDone;
  if (!final && showElapsed(game, now) < resultMoments(game, content).get(playerId)!) return null;

  const a = round.answers.get(playerId);
  const metric = metricOf(datasetOf(content, round), round.question.metric);
  const last = a?.accepted ?? a?.rejected.at(-1);
  const name = last ? entityOf(content, round, last.entityId).name : null;
  const score = round.practice ? undefined : round.scores.get(playerId);
  let breakdown: NonNullable<PlayerView["result"]>["breakdown"] = null;
  if (score) {
    const { playerId: _id, closeness: _closeness, ...parts } = score;
    breakdown = parts;
  }
  return {
    name,
    value: last ? formatValue(last.actual, metric) : null,
    difference: last ? formatDifference(last.actual, round.bar, metric) : null,
    compare: last ? comparison(content, metric.id, last.actual - round.bar, name!) : null,
    cleared: !!a?.accepted,
    breakdown,
    golden: round.golden.has(playerId),
    practice: round.practice,
    final,
  };
}

/** When the clapping should start to speed up: before the best jump of the round. */
function crowdOf(game: Game, content: Content, now: number): PlayerView["crowd"] {
  if (game.phase !== "reveal" || game.revealDone) return null;
  if (game.round!.raise) return { buildInMs: null };
  const { rejected, jumps } = revealOrder(game, content, game.round!);
  const best = revealTimeline(rejected.length, jumps.length).jumpAt.at(-1);
  if (best === undefined) return { buildInMs: null };
  const buildInMs = best - CLAP_BUILD_MS - showElapsed(game, now);
  return { buildInMs: buildInMs + CLAP_BUILD_MS > 0 ? buildInMs : null };
}

export function hostView(game: Game, content: Content, room: RoomInfo): HostView {
  const round = game.round;
  const answering = game.phase === "question" || game.phase === "answering";
  const inReveal = game.phase === "reveal" && round !== null;
  return {
    code: room.code,
    phase: game.phase,
    paused: game.pausedMs !== null,
    remainingMs: remaining(game, room.now),
    settings: game.settings,
    categories: categoriesOf(content),
    join: room.join,
    players: [...game.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      connected: p.connected,
      status: answering ? (isDone(round?.answers.get(p.id)) ? "done" : "thinking") : null,
    })),
    question: BETWEEN.includes(game.phase) ? null : questionView(game, content),
    topic: topicView(game),
    golden: answering ? (round?.golden.size ?? 0) : 0,
    raise: raiseView(game, content, room.now),
    intro: game.phase === "intro"
      ? { elapsedMs: Math.max(0, (game.pausedMs !== null ? game.pausedAt : room.now) - game.introStartedAt) }
      : null,
    reveal: inReveal && !round.raise ? revealView(game, content, room.now) : null,
    unrecognized:
      inReveal && !round.raise && game.revealDone
        ? round.unrecognized
            .filter((u) => !round.answers.get(u.playerId)?.accepted)
            .map((u) => ({ id: u.id, playerId: u.playerId, text: u.text }))
        : [],
    standings: game.phase === "scoreboard" || game.phase === "podium" ? standings(game) : [],
    awards: game.phase === "podium" ? awards(game, content) : [],
  };
}

export function playerView(game: Game, content: Content, playerId: string, room: RoomInfo): PlayerView | null {
  const player = game.players.get(playerId);
  if (!player) return null;
  const round = game.round;
  const table = standings(game);
  const mine = table.find((s) => s.id === playerId)!;
  const above = table.filter((s) => s.score > player.score).at(-1);

  let answer: PlayerView["answer"] = null;
  const raising = contest(game);
  // In the contest only those still in have anything to answer.
  const answers = !raising || raising.contenders.get(playerId)?.outAt === null;
  if (game.phase === "answering" && round && answers) {
    const a = round.answers.get(playerId);
    answer = {
      state: a?.accepted ? "accepted" : a?.out ? "out" : a?.pending ? "confirm" : "open",
      accepted: a?.accepted ? entityOf(content, round, a.accepted.entityId).name : null,
      rejected: (a?.rejected ?? []).map((r) => entityOf(content, round, r.entityId).name),
      options: (a?.pending?.options ?? []).map((id) => ({ id, name: entityOf(content, round, id).name })),
      series: a?.pending?.series ?? false,
      attemptsLeft: raising ? RAISE_MISSES - raising.contenders.get(playerId)!.misses : MAX_REJECTIONS - (a?.rejected.length ?? 0),
      lastCall: game.lastCall,
    };
  }

  return {
    code: room.code,
    phase: game.phase,
    paused: game.pausedMs !== null,
    remainingMs: remaining(game, room.now),
    me: {
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      score: player.score,
      rank: mine.rank,
      players: game.players.size,
      ahead: above ? { name: above.name, points: above.score - player.score } : null,
    },
    question: BETWEEN.includes(game.phase) ? null : questionView(game, content),
    topic: playerTopic(game, playerId),
    golden: !BETWEEN.includes(game.phase) && (round?.golden.has(playerId) ?? false),
    raise: playerRaise(game, content, playerId, room.now),
    answer,
    crowd: crowdOf(game, content, room.now),
    result: resultOf(game, content, playerId, room.now),
    awards: game.phase === "podium" ? awards(game, content).filter((a) => a.playerId === playerId) : [],
  };
}
