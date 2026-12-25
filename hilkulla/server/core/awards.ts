/** Honourable mentions on the podium. */
import type { Award } from "../../shared/protocol.ts";
import { formatNumber } from "../../shared/format.ts";
import type { Game } from "./game.ts";

interface Tally {
  id: string;
  accepted: number;
  closeness: number;
  elapsed: number;
  rejected: number;
  perfect: number;
}

export function awards(game: Game): Award[] {
  const tallies: Tally[] = [...game.players.keys()].map((id) => {
    const t: Tally = { id, accepted: 0, closeness: 0, elapsed: 0, rejected: 0, perfect: 0 };
    for (const round of game.history) {
      const answer = round.answers.get(id);
      if (!answer) continue;
      t.rejected += answer.rejected.length;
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

  // Averages only count for players who got through a fair share of the rounds.
  const needed = Math.max(1, Math.ceil(game.history.length * 0.4));
  const regulars = tallies.filter((t) => t.accepted >= needed);
  const top = (list: Tally[], score: (t: Tally) => number) =>
    list.reduce<Tally | undefined>((best, t) => (!best || score(t) > score(best) ? t : best), undefined);

  const out: Award[] = [];
  const skim = top(regulars, (t) => t.closeness / t.accepted);
  if (skim) {
    out.push({ id: "skim", playerId: skim.id, detail: `${formatNumber((100 * skim.closeness) / skim.accepted)} %` });
  }
  const fastest = top(regulars, (t) => -t.elapsed / t.accepted);
  if (fastest) {
    out.push({ id: "fastest", playerId: fastest.id, detail: `${formatNumber(fastest.elapsed / fastest.accepted / 1000, 1)} s` });
  }
  const perfect = top(tallies.filter((t) => t.perfect > 0), (t) => t.perfect);
  if (perfect) out.push({ id: "perfect", playerId: perfect.id, detail: `${perfect.perfect} ×` });
  const knocker = top(tallies.filter((t) => t.rejected > 0), (t) => t.rejected);
  if (knocker) out.push({ id: "knocker", playerId: knocker.id, detail: `${knocker.rejected} ×` });
  return out;
}
