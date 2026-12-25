/**
 * What each audience is allowed to see. This is the only place that turns state into messages,
 * so "phones never get values or other people's answers before the reveal" is decided here.
 */
import { formatDifference, formatThreshold, formatValue } from "../../shared/format.ts";
import type {
  BestAnswer, HostView, PlayerView, QuestionView, RevealAttempt, RevealJump, RevealView, Standing,
} from "../../shared/protocol.ts";
import { awards } from "./awards.ts";
import type { Content } from "./content.ts";
import { categoriesOf, isDone, type Game, type Round } from "./game.ts";
import { MAX_REJECTIONS } from "./scoring.ts";
import { metricOf, qualifiers } from "./threshold.ts";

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

export function questionView(game: Game, content: Content): QuestionView | null {
  const round = game.round;
  if (!round) return null;
  const dataset = datasetOf(content, round);
  const metric = metricOf(dataset, round.question.metric);
  const bar = formatThreshold(round.bar, metric);
  return {
    id: round.id,
    number: round.number,
    total: game.settings.rounds,
    double: round.double,
    text: round.question.text.replace("{raja}", bar),
    bar,
    direction: round.question.direction,
    dataset: dataset.name,
    definition: metric.showDefinition ? metric.definition : null,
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

export function revealView(game: Game, content: Content, now: number): RevealView {
  const round = game.round!;
  const dataset = datasetOf(content, round);
  const metric = metricOf(dataset, round.question.metric);
  const { direction } = round.question;
  const bar = round.bar;
  /** Sorts worse answers first. */
  const worseFirst = (a: number, b: number) => (direction === "min" ? b - a : a - b);

  const attempt = (entityId: string, actual: number, playerIds: string[]): RevealAttempt => ({
    key: entityId,
    name: entityOf(content, round, entityId).name,
    value: formatValue(actual, metric),
    difference: formatDifference(actual, bar, metric),
    playerIds,
  });

  const rejected = new Map<string, { actual: number; ids: string[] }>();
  const accepted = new Map<string, { actual: number; scored: number; ids: string[] }>();
  const noAnswer: string[] = [];
  for (const id of game.players.keys()) {
    const answer = round.answers.get(id);
    for (const r of answer?.rejected ?? []) {
      const group = rejected.get(r.entityId) ?? { actual: r.actual, ids: [] };
      group.ids.push(id);
      rejected.set(r.entityId, group);
    }
    if (answer?.accepted) {
      const { entityId, actual, value } = answer.accepted;
      const group = accepted.get(entityId) ?? { actual, scored: value, ids: [] };
      group.ids.push(id);
      accepted.set(entityId, group);
    } else if (!answer?.rejected.length) {
      noAnswer.push(id);
    }
  }

  const nameSort = (a: string, b: string) =>
    entityOf(content, round, a).name.localeCompare(entityOf(content, round, b).name, "fi");

  const jumps: RevealJump[] = [...accepted]
    // Worst first. Among equal values the group with fewer points goes first.
    .sort(([ka, a], [kb, b]) => {
      const points = (g: { ids: string[] }) => Math.max(...g.ids.map((id) => round.scores.get(id)?.total ?? 0));
      return worseFirst(a.scored, b.scored) || points(a) - points(b) || nameSort(ka, kb);
    })
    .map(([entityId, group]) => {
      const players = group.ids
        .map((id) => ({ id, points: round.scores.get(id)?.total ?? 0 }))
        .sort((a, b) => b.points - a.points);
      const score = round.scores.get(players[0]!.id);
      return {
        ...attempt(entityId, group.actual, players.map((p) => p.id)),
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
    rejected: [...rejected]
      .sort(([ka, a], [kb, b]) => worseFirst(a.actual, b.actual) || nameSort(ka, kb))
      .map(([entityId, g]) => attempt(entityId, g.actual, g.ids)),
    jumps,
    noAnswer,
    best: describe(best),
    familiar: familiar ? describe(familiar) : null,
    source: { name: metric.source.name, url: metric.source.url, date: metric.source.date },
    definition: metric.definition,
    elapsedMs: Math.max(0, (game.pausedMs !== null ? game.pausedAt : now) - round.revealStartedAt),
    done: game.revealDone,
  };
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
    question: game.phase === "lobby" || game.phase === "podium" ? null : questionView(game, content),
    reveal: inReveal ? revealView(game, content, room.now) : null,
    unrecognized:
      inReveal && game.revealDone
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
  if (game.phase === "answering" && round) {
    const a = round.answers.get(playerId);
    answer = {
      state: a?.accepted ? "accepted" : a?.out ? "out" : a?.pending ? "confirm" : "open",
      accepted: a?.accepted ? entityOf(content, round, a.accepted.entityId).name : null,
      rejected: (a?.rejected ?? []).map((r) => entityOf(content, round, r.entityId).name),
      options: (a?.pending?.options ?? []).map((id) => ({ id, name: entityOf(content, round, id).name })),
      series: a?.pending?.series ?? false,
      attemptsLeft: MAX_REJECTIONS - (a?.rejected.length ?? 0),
      lastCall: game.lastCall,
    };
  }

  let result: PlayerView["result"] = null;
  if (round && ((game.phase === "reveal" && game.revealDone) || game.phase === "scoreboard")) {
    const a = round.answers.get(playerId);
    const metric = metricOf(datasetOf(content, round), round.question.metric);
    const last = a?.accepted ?? a?.rejected.at(-1);
    const score = round.scores.get(playerId);
    const { playerId: _id, closeness: _closeness, ...breakdown } = score ?? { playerId: "", closeness: 0 };
    result = {
      name: last ? entityOf(content, round, last.entityId).name : null,
      value: last ? formatValue(last.actual, metric) : null,
      difference: last ? formatDifference(last.actual, round.bar, metric) : null,
      breakdown: score ? (breakdown as NonNullable<PlayerView["result"]>["breakdown"]) : null,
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
    question: game.phase === "lobby" || game.phase === "podium" ? null : questionView(game, content),
    answer,
    result,
    awards: game.phase === "podium" ? awards(game, content).filter((a) => a.playerId === playerId) : [],
  };
}
