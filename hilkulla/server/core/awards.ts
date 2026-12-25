/** Honourable mentions on the podium. */
import type { Award, AwardId } from "../../shared/protocol.ts";
import { formatNumber } from "../../shared/format.ts";
import type { Content } from "./content.ts";
import type { Game } from "./game.ts";

interface Tally {
  id: string;
  accepted: number;
  closeness: number;
  elapsed: number;
  rejected: number;
  perfect: number;
  /** Answers, right or wrong, that not everybody would have thought of. */
  bold: number;
}

/** Everyone who qualifies for one award, the most deserving first. */
interface Ranking {
  id: AwardId;
  candidates: { playerId: string; detail: string }[];
}

/** The raise contest is scored by heights, so it says nothing about how closely anyone skimmed. */
const ordinary = (game: Game) => game.history.filter((r) => !r.raise);

function tallyUp(game: Game, content: Content): Tally[] {
  const familiarity = new Map<string, number>();
  for (const [datasetId, { dataset }] of content.datasets) {
    for (const e of dataset.entities) familiarity.set(`${datasetId}/${e.id}`, e.familiarity);
  }
  return [...game.players.keys()].map((id) => {
    const t: Tally = { id, accepted: 0, closeness: 0, elapsed: 0, rejected: 0, perfect: 0, bold: 0 };
    for (const round of ordinary(game)) {
      const answer = round.answers.get(id);
      if (!answer) continue;
      t.rejected += answer.rejected.length;
      const tried = [...answer.rejected, ...(answer.accepted ? [answer.accepted] : [])];
      t.bold += tried.filter((a) => (familiarity.get(`${round.question.dataset}/${a.entityId}`) ?? 3) < 3).length;
      const score = round.scores.get(id);
      if (answer.accepted && score) {
        t.accepted++;
        t.closeness += score.closeness;
        t.elapsed += answer.accepted.elapsedMs;
        if (score.perfect) t.perfect++;
      }
    }
    return t;
  });
}

function rankings(tallies: Tally[], rounds: number): Ranking[] {
  // Averages only count for players who got through a fair share of the rounds.
  const needed = Math.max(1, Math.ceil(rounds * 0.4));
  const regulars = tallies.filter((t) => t.accepted >= needed);
  const rank = (id: AwardId, list: Tally[], score: (t: Tally) => number, detail: (t: Tally) => string): Ranking => ({
    id,
    candidates: [...list].sort((a, b) => score(b) - score(a)).map((t) => ({ playerId: t.id, detail: detail(t) })),
  });
  return [
    rank("skim", regulars, (t) => t.closeness / t.accepted, (t) => `${formatNumber((100 * t.closeness) / t.accepted)} %`),
    rank("fastest", regulars, (t) => -t.elapsed / t.accepted, (t) => `${formatNumber(t.elapsed / t.accepted / 1000, 1)} s`),
    rank("perfect", tallies.filter((t) => t.perfect > 0), (t) => t.perfect, (t) => `${t.perfect} ×`),
    rank("bold", tallies.filter((t) => t.bold > 0), (t) => t.bold, (t) => `${t.bold} ×`),
    rank("knocker", tallies.filter((t) => t.rejected > 0), (t) => t.rejected, (t) => `${t.rejected} ×`),
  ];
}

/**
 * Deals the awards so that as many players as possible get one. Among the deals that reach
 * the most players, the one that stays closest to who did best wins.
 */
export function deal(lists: Ranking[]): Award[] {
  // With five awards nobody past fifth place can ever be needed.
  const depth = lists.length;
  let best: { players: number; misses: number; picks: number[] } | null = null;
  const picks: number[] = [];
  const taken = new Map<string, number>();

  const search = (i: number, misses: number) => {
    if (i === lists.length) {
      const players = taken.size;
      if (!best || players > best.players || (players === best.players && misses < best.misses)) {
        best = { players, misses, picks: [...picks] };
      }
      return;
    }
    const { candidates } = lists[i]!;
    if (candidates.length === 0) {
      picks[i] = -1;
      return search(i + 1, misses);
    }
    for (let rank = 0; rank < Math.min(depth, candidates.length); rank++) {
      const { playerId } = candidates[rank]!;
      taken.set(playerId, (taken.get(playerId) ?? 0) + 1);
      picks[i] = rank;
      search(i + 1, misses + rank);
      const left = taken.get(playerId)! - 1;
      if (left) taken.set(playerId, left);
      else taken.delete(playerId);
    }
  };
  search(0, 0);

  return lists.flatMap((list, i) => {
    const pick = list.candidates[best!.picks[i]!];
    return pick ? [{ id: list.id, ...pick }] : [];
  });
}

export function awards(game: Game, content: Content): Award[] {
  return deal(rankings(tallyUp(game, content), ordinary(game).length));
}
