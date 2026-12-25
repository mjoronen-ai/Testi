/** Everything that crosses the network. Incoming messages are validated with these schemas. */
import { z } from "./zod.ts";
import { AvatarSchema, type Avatar } from "./avatar.ts";

export const NAME_MAX = 16;
export const ANSWER_MAX = 60;
export const ROOM_CODE_LETTERS = "ABCDEFGHJKLMNPRSTUVXYZ";
export const ROOM_CODE_LENGTH = 4;

export const PHASES = ["lobby", "intro", "topic", "question", "answering", "reveal", "scoreboard", "podium"] as const;
export type Phase = (typeof PHASES)[number];

export const SettingsSchema = z.strictObject({
  rounds: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  answerSeconds: z.union([z.literal(20), z.literal(40), z.literal(60)]),
  /** Empty means all of them. */
  categories: z.array(z.string().max(30)).max(30),
  difficulty: z.enum(["easy", "mixed", "hard"]),
  doubleLast: z.boolean(),
  /** A tutorial and a round without points before the first real one. */
  practice: z.boolean(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  rounds: 10,
  answerSeconds: 40,
  categories: [],
  difficulty: "mixed",
  doubleLast: true,
  practice: true,
};

const code = z.string().trim().toUpperCase().length(ROOM_CODE_LENGTH);
const token = z.string().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/);

/** Names lose control and invisible characters and repeated spaces. */
export const cleanName = (name: string) =>
  [...name.normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim()]
    .slice(0, NAME_MAX)
    .join("")
    .trim();

const playerName = z.string().max(100).transform(cleanName).pipe(z.string().min(1));

export const HostResumeSchema = z.strictObject({ code, hostToken: token });
export const PlayerJoinSchema = z.strictObject({ code, token, name: playerName, avatar: AvatarSchema });
export const PlayerProfileSchema = z.strictObject({ name: playerName, avatar: AvatarSchema });
export const SubmitSchema = z.strictObject({ round: z.number().int(), text: z.string().trim().min(1).max(ANSWER_MAX) });
export const ConfirmSchema = z.strictObject({ round: z.number().int(), entityId: z.string().max(80).nullable() });
/** Taps since the last message; a phone sends at most four of these a second. */
export const ClapSchema = z.strictObject({ n: z.number().int().min(1).max(20) });
export const CLAP_SEND_MS = 250;
/** What the host hears of the crowd: taps and how many phones they came from. */
export interface Claps {
  taps: number;
  players: number;
}
export const TopicSchema = z.strictObject({ category: z.string().max(30) });
export const GoldenSchema = z.strictObject({ on: z.boolean() });
export const SearchSchema = z.strictObject({ q: z.string().trim().min(1).max(ANSWER_MAX) });
export const LookupSchema = z.strictObject({ code });

export const HostCommandSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("start") }),
  z.strictObject({ type: z.literal("next") }),
  z.strictObject({ type: z.literal("pause") }),
  z.strictObject({ type: z.literal("resume") }),
  z.strictObject({ type: z.literal("extend") }),
  z.strictObject({ type: z.literal("skip") }),
  z.strictObject({ type: z.literal("toLobby") }),
  z.strictObject({ type: z.literal("kick"), playerId: z.string().max(40) }),
  z.strictObject({ type: z.literal("settings"), settings: SettingsSchema }),
  z.strictObject({ type: z.literal("address"), address: z.string().max(60) }),
  z.strictObject({ type: z.literal("merge"), unrecognizedId: z.number().int(), entityId: z.string().max(80) }),
]);
export type HostCommand = z.infer<typeof HostCommandSchema>;

export type SubmitReply =
  | { kind: "accepted"; name: string }
  | { kind: "rejected"; name: string; direction: "min" | "max"; attemptsLeft: number }
  | { kind: "repeat"; name: string }
  | { kind: "confirm"; options: { id: string; name: string }[]; series: boolean }
  | { kind: "notFound" }
  | { kind: "otherDataset"; name: string; as: string[]; wanted: string }
  | { kind: "excluded"; name: string; reason: string }
  | { kind: "noData"; name: string }
  /** Raise contest: this answer has been given already. */
  | { kind: "used"; name: string }
  | { kind: "declined" }
  | { kind: "closed" };

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: Avatar;
  score: number;
  connected: boolean;
}

/** The host sees who has answered, never what or how it went. */
export type AnswerStatus = "thinking" | "done";

export interface QuestionView {
  /** Increases with every question, also skipped ones. */
  id: number;
  /** 0 is the practice round. */
  number: number;
  practice: boolean;
  total: number;
  double: boolean;
  text: string;
  bar: string;
  direction: "min" | "max";
  dataset: string;
  definition: string | null;
  /** The raise contest round. */
  contest: boolean;
}

export interface Breakdown {
  base: number;
  bestOfRound: number;
  perfect: number;
  spacing: number;
  slow: number;
  rejected: number;
  doubled: number;
  total: number;
}

/** Before a question: its subject, and whose golden jump it is. */
export interface TopicView {
  number: number;
  total: number;
  double: boolean;
  options: string[];
  /** Who is choosing, or did choose; null when the game drew the topic. */
  chooser: { id: string; name: string; avatar: Avatar } | null;
  /** Null while it is being chosen. */
  category: string | null;
  /** The host is told how many golden jumps there are, not whose. */
  golden: number;
  /** The last round in which a golden jump can be used. */
  lastChance: boolean;
}

/** The raise contest as the host screen sees it. */
export interface RaiseView {
  /** -1 while the rules are shown, then 0 to 4. */
  level: number;
  bars: string[];
  points: number[];
  contenders: { id: string; cleared: number; misses: number; out: boolean }[];
  /** After a height: everyone who was at it jumps at once. */
  jumps: {
    playerId: string;
    ok: boolean;
    /** What they answered; for one who cleared nothing, the last miss, or null. */
    answer: string | null;
    value: string | null;
  }[] | null;
  /** How far into the jumps we are. */
  elapsedMs: number;
  source: { name: string; date: string };
  definition: string;
}

export interface RevealAttempt {
  key: string;
  name: string;
  value: string;
  difference: string;
  /** Something familiar about the size of the difference, or null. */
  compare: string | null;
  playerIds: string[];
}

export interface LineItem {
  key: string;
  name: string;
  value: string;
  /** Who answered this, rightly or not. */
  playerIds: string[];
}

/** What stands closest to the bar; both sides run from the largest value down. */
export interface BarLine {
  over: LineItem[];
  under: LineItem[];
}

export interface RevealJump extends RevealAttempt {
  players: { id: string; points: number }[];
  /** 0 = just skims the bar, 1 = clears it by the most. */
  clearance: number;
  perfect: boolean;
}

export interface BestAnswer {
  names: string[];
  more: number;
  value: string;
  difference: string;
}

export interface RevealView {
  rejected: RevealAttempt[];
  /** Worst first; the last one is the best answer of the round. */
  jumps: RevealJump[];
  noAnswer: string[];
  /** Who jumped golden this round; the screen shows it at their jump. */
  golden: string[];
  best: BestAnswer;
  /** The best answer everybody knows, when the best possible one is something rarer. */
  familiar: BestAnswer | null;
  line: BarLine;
  source: { name: string; url: string; date: string };
  definition: string;
  /** How far into the show we are, when this view was sent. */
  elapsedMs: number;
  done: boolean;
}

export type AwardId = "skim" | "fastest" | "knocker" | "perfect" | "bold";

export interface Award {
  id: AwardId;
  playerId: string;
  /** Preformatted detail, e.g. "3,2 s". */
  detail: string;
}

export interface Standing extends PublicPlayer {
  rank: number;
  /** Positive = climbed. */
  change: number;
  gained: number;
}

export interface HostView {
  code: string;
  phase: Phase;
  paused: boolean;
  /** Milliseconds left in the current timed phase. */
  remainingMs: number | null;
  settings: Settings;
  categories: { id: string; questions: number }[];
  join: { url: string; addresses: { address: string; label: string }[]; address: string | null };
  players: (PublicPlayer & { status: AnswerStatus | null })[];
  question: QuestionView | null;
  intro: { elapsedMs: number } | null;
  topic: TopicView | null;
  /** Golden jumps in the round being answered. */
  golden: number;
  raise: RaiseView | null;
  reveal: RevealView | null;
  unrecognized: { id: number; playerId: string; text: string }[];
  standings: Standing[];
  awards: Award[];
}

export interface PlayerView {
  code: string;
  phase: Phase;
  paused: boolean;
  remainingMs: number | null;
  me: {
    id: string;
    name: string;
    avatar: Avatar;
    score: number;
    rank: number;
    players: number;
    /** The next player above. */
    ahead: { name: string; points: number } | null;
  };
  question: QuestionView | null;
  topic: {
    number: number;
    total: number;
    double: boolean;
    /** Given only to the one choosing, while they choose. */
    options: string[] | null;
    chooser: string | null;
    category: string | null;
    /** open: can be called or taken back now. armed: called. used: gone. off: not in this round. */
    golden: "open" | "armed" | "used" | "off";
    lastChance: boolean;
  } | null;
  /** My golden jump is on in this round. */
  golden: boolean;
  /** Set while the round is the raise contest. */
  raise: {
    level: number;
    levels: number;
    /** This height's bar and what it is worth. */
    bar: string;
    worth: number;
    cleared: number;
    misses: number;
    /** Dropped out, at this height or earlier; or joined too late to take part. */
    state: "in" | "out" | "watching";
    /** False until the jumps of a height have been seen on the big screen. */
    seen: boolean;
    /** Answers that cannot be given again. */
    used: string[];
    points: number;
  } | null;
  answer: {
    state: "open" | "confirm" | "accepted" | "out";
    accepted: string | null;
    rejected: string[];
    options: { id: string; name: string }[];
    /** The options are parts of a series ("which film?"). */
    series: boolean;
    attemptsLeft: number;
    /** Only confirming is possible: time is up. */
    lastCall: boolean;
  } | null;
  /** During the reveal: when the rhythm of the clapping picks up, counted from now. */
  crowd: { buildInMs: number | null } | null;
  /** Only once the player's own jump has been seen on the host screen. */
  result: {
    name: string | null;
    value: string | null;
    difference: string | null;
    compare: string | null;
    cleared: boolean;
    /** Null when nothing was accepted, and always in the practice round. */
    breakdown: Breakdown | null;
    golden: boolean;
    practice: boolean;
    /** The show is over: points are on the board and ranks can be told. */
    final: boolean;
  } | null;
  awards: Award[];
}
