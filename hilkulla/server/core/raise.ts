/** The raise contest: one question, five rising bars, and three misses in all. */

export const RAISE_LEVELS = 5;
/** Points for each height cleared; 1 200 in all, the same as the best ordinary round. */
export const LEVEL_POINTS: readonly number[] = [100, 150, 250, 300, 400];
export const RAISE_MISSES = 3;
/** Above the highest bar there must still be at least this many answers everybody knows. */
export const RAISE_FAMILIAR_AT_TOP = 5;

/** The round around the middle that is played as a contest; none in a short game. */
export const raiseRoundFor = (rounds: number): number | null => (rounds === 10 ? 5 : rounds === 15 ? 8 : null);

export interface Contender {
  /** Heights cleared. They are always the lowest ones: missing one ends the contest. */
  cleared: number;
  misses: number;
  /** The level at which this player dropped out, or null while still in. */
  outAt: number | null;
  /** Answers already given, right or wrong; none of them may be given again. */
  used: Set<string>;
}

export interface Raise {
  /** The raise question's id. */
  id: string;
  bars: number[];
  /** -1 while the rules are shown, then 0 to 4. */
  level: number;
  contenders: Map<string, Contender>;
}

export const newContender = (): Contender => ({ cleared: 0, misses: 0, outAt: null, used: new Set() });

export const raisePoints = (cleared: number) => LEVEL_POINTS.slice(0, cleared).reduce((sum, p) => sum + p, 0);
