/** Picking the topics on offer and whose turn it is to choose among them. */
import { pick, type Rng } from "./random.ts";

export const TOPIC_OPTIONS = 3;

/**
 * Up to three topics. Ones with questions still unasked come first, and the previous topic is
 * offered again only when there is nothing else to offer in its place.
 */
export function drawTopics(all: readonly string[], fresh: ReadonlySet<string>, previous: string | null, rng: Rng): string[] {
  const rank = (topic: string) => (topic === previous ? 2 : 0) + (fresh.has(topic) ? 0 : 1);
  const options: string[] = [];
  const left = [...all];
  while (options.length < TOPIC_OPTIONS && left.length > 0) {
    const best = Math.min(...left.map(rank));
    const chosen = pick(left.filter((t) => rank(t) === best), rng);
    options.push(chosen);
    left.splice(left.indexOf(chosen), 1);
  }
  return options;
}

/**
 * The player who is last in the standings chooses, but never twice in a row. Null when nobody
 * can, and then the game draws the topic itself.
 */
export function chooserFor(
  players: readonly { id: string; score: number; connected: boolean }[],
  previous: string | null,
  rng: Rng,
): string | null {
  const eligible = players.filter((p) => p.connected && p.id !== previous);
  if (eligible.length === 0) return null;
  const lowest = Math.min(...eligible.map((p) => p.score));
  return pick(eligible.filter((p) => p.score === lowest), rng).id;
}
