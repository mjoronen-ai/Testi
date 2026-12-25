/**
 * The order of the reveal: who is shown when. The host screen follows it, and each phone is
 * told its own result only after its own jump has been seen.
 */
import { jumpDuration, RAISE_SEEN_MS, REJECT_MS, revealTimeline, SEEN_MARGIN_MS } from "../../shared/reveal.ts";
import type { Content } from "./content.ts";
import type { Game, Round } from "./game.ts";

export interface Attempted {
  entityId: string;
  actual: number;
  playerIds: string[];
}

export interface RevealOrder {
  /** Worst first. */
  rejected: Attempted[];
  /** Worst first; the last one is the best answer of the round. */
  jumps: Attempted[];
  noAnswer: string[];
}

export function revealOrder(game: Game, content: Content, round: Round): RevealOrder {
  const dataset = content.datasets.get(round.question.dataset)!.dataset;
  const nameOf = (id: string) => dataset.entities.find((e) => e.id === id)!.name;
  const nameSort = (a: string, b: string) => nameOf(a).localeCompare(nameOf(b), "fi");
  /** Sorts worse answers first. */
  const worseFirst = (a: number, b: number) => (round.question.direction === "min" ? b - a : a - b);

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

  const points = (ids: string[]) => Math.max(...ids.map((id) => round.scores.get(id)?.total ?? 0));
  const byPoints = (a: string, b: string) => (round.scores.get(b)?.total ?? 0) - (round.scores.get(a)?.total ?? 0);
  return {
    rejected: [...rejected]
      .sort(([ka, a], [kb, b]) => worseFirst(a.actual, b.actual) || nameSort(ka, kb))
      .map(([entityId, g]) => ({ entityId, actual: g.actual, playerIds: g.ids })),
    jumps: [...accepted]
      // Among equal values the group with fewer points goes first.
      .sort(([ka, a], [kb, b]) => worseFirst(a.scored, b.scored) || points(a.ids) - points(b.ids) || nameSort(ka, kb))
      .map(([entityId, g]) => ({ entityId, actual: g.actual, playerIds: [...g.ids].sort(byPoints) })),
    noAnswer,
  };
}

/** For each player, how far into the show their own jump has been seen. */
export function resultMoments(game: Game, content: Content): Map<string, number> {
  const round = game.round!;
  const { rejected, jumps, noAnswer } = revealOrder(game, content, round);
  const timeline = revealTimeline(rejected.length, jumps.length);
  const moments = new Map<string, number>(noAnswer.map((id) => [id, timeline.outroAt]));
  rejected.forEach((g, i) => {
    // Somebody with several failed tries has been seen only after the last of them.
    for (const id of g.playerIds) {
      moments.set(id, Math.max(moments.get(id) ?? 0, timeline.rejectAt[i]! + REJECT_MS + SEEN_MARGIN_MS));
    }
  });
  jumps.forEach((g, i) => {
    for (const id of g.playerIds) moments.set(id, timeline.jumpAt[i]! + jumpDuration(timeline, i) + SEEN_MARGIN_MS);
  });
  return moments;
}

/** Milliseconds into the show right now. */
export const showElapsed = (game: Game, now: number) =>
  Math.max(0, (game.pausedMs !== null ? game.pausedAt : now) - game.round!.revealStartedAt);

/** The next time some phone has something new to show, or null. */
export function nextResultAt(game: Game, content: Content, now: number): number | null {
  if (game.phase !== "reveal" || game.revealDone || game.pausedMs !== null) return null;
  const elapsed = showElapsed(game, now);
  // In the raise contest everyone jumps at once.
  const moments = game.round!.raise ? [RAISE_SEEN_MS] : [...resultMoments(game, content).values()];
  const ahead = moments.filter((at) => at > elapsed);
  return ahead.length > 0 ? game.round!.revealStartedAt + Math.min(...ahead) : null;
}
