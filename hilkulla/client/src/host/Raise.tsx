/** The raise contest on the big screen: the rules, each height, and everyone jumping at once. */
import { memo, useMemo, useRef, type CSSProperties } from "react";
import type { Socket } from "socket.io-client";
import { fi } from "../../../shared/i18n/fi.ts";
import type { HostView, PublicPlayer, RaiseView } from "../../../shared/protocol.ts";
import { RAISE_ANSWER_MS } from "../../../shared/reveal.ts";
import { sounds } from "../audio/sound.ts";
import { Avatar, type Pose } from "../avatar/Avatar.tsx";
import { TimeBar } from "../ui/common.tsx";
import { useCue, useShowClock } from "./clock.ts";
import { useCrowd } from "./crowd.ts";
import { RoundHeader, useAthleteSize } from "./Screens.tsx";
import { URGENT_MS } from "./useSounds.ts";
import "../styles/raise.css";

/** The run at the bar starts a moment after the lanes appear, and lasts this long. */
const RUN_DELAY_MS = 300;
const RUN_MS = 1500;
/** Above this many lanes there is room only for the name and the answer. */
const COMPACT = 12;

/** The five bars, the highest on top. */
function Ladder({ raise }: { raise: RaiseView }) {
  return (
    <ol className="ladder">
      {raise.bars.map((bar, i) => (
        <li key={bar} className={i === raise.level ? "now" : i < raise.level ? "done" : ""}>
          <span className="ladder-mark" aria-hidden="true">{i < raise.level ? "✓" : i === raise.level ? "▶" : ""}</span>
          <span className="ladder-bar">{bar}</span>
          <span className="ladder-points">{fi.raise.worth(raise.points[i]!)}</span>
        </li>
      )).reverse()}
    </ol>
  );
}

export function RaiseIntro({ view, remainingMs }: { view: HostView; remainingMs: number | null }) {
  const q = view.question!;
  return (
    <div className="screen-host raise-intro">
      <RoundHeader view={view} />
      <h1 className="raise-title">{fi.raise.title}!</h1>
      <p className="raise-question">{q.text}</p>
      {q.definition && <p className="definition">{q.definition}</p>}
      <div className="raise-explain">
        <Ladder raise={view.raise!} />
        <ul className="raise-rules">
          <li>{fi.raise.intro}</li>
          {fi.raise.rules.map((rule) => <li key={rule}>{rule}</li>)}
        </ul>
      </div>
      <p className="ready-count" aria-hidden="true">{Math.ceil((remainingMs ?? 0) / 1000)}</p>
    </div>
  );
}

/** Those who have dropped out, on the bench, bouncing to their own clapping. */
function Bench({ players, bench }: { players: PublicPlayer[]; bench: React.Ref<HTMLDivElement> }) {
  if (players.length === 0) return null;
  return (
    <div className="raise-bench">
      <span className="bench-label">{fi.raise.stand}</span>
      <div ref={bench} className="bench-seats" aria-hidden="true">
        {players.map((p) => <Avatar key={p.id} avatar={p.avatar} />)}
      </div>
    </div>
  );
}

export function RaiseAnswering({ view, remainingMs, socket }: { view: HostView; remainingMs: number | null; socket: Socket }) {
  const raise = view.raise!;
  const q = view.question!;
  const contenders = new Map(raise.contenders.map((c) => [c.id, c]));
  const jumping = view.players.filter((p) => contenders.get(p.id)?.out === false);
  const resting = view.players.filter((p) => contenders.get(p.id)?.out !== false);
  const done = jumping.filter((p) => p.status === "done").length;
  const urgent = remainingMs !== null && remainingMs <= URGENT_MS;
  const athletes = useAthleteSize(jumping.length);
  const bench = useRef<HTMLDivElement>(null);
  useCrowd(socket, bench, () => null, false);
  const crowded = jumping.length > 16;
  return (
    <div className="screen-host raise-screen">
      <RoundHeader view={view} />
      <h1 className="raise-question">{q.text}</h1>
      <TimeBar remainingMs={remainingMs ?? 0} totalMs={Math.max(RAISE_ANSWER_MS, remainingMs ?? 0)} />
      <div className={crowded ? "raise-field crowded" : "raise-field"}>
        <Ladder raise={raise} />
        <div className="raise-jumpers">
          <p className="answered">
            {fi.host.answerNow} <strong>{fi.host.answered(done, jumping.length)}</strong>
          </p>
          <ul ref={athletes.ref} className={`athletes ${crowded ? "crowded" : ""}`} style={crowded ? undefined : athletes.style}>
            {jumping.map((p) => {
              const misses = contenders.get(p.id)!.misses;
              return (
                <li key={p.id} className={`athlete ${p.status ?? ""} ${p.connected ? "" : "away"}`}>
                  <Avatar avatar={p.avatar} pose={p.status === "done" ? "done" : urgent ? "nervous" : "think"} />
                  <span className="athlete-name">{p.name}</span>
                  <span className="athlete-status">{!p.connected ? "⚠" : p.status === "done" ? "✓" : "…"}</span>
                  {misses > 0 && (
                    <span className="athlete-misses">
                      <span aria-hidden="true">{"✕".repeat(misses)}</span>
                      <span className="visually-hidden">{fi.raise.misses(misses)}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <Bench players={resting} bench={bench} />
        </div>
      </div>
    </div>
  );
}

interface LaneProps {
  player: PublicPlayer;
  ok: boolean;
  answer: string | null;
  value: string | null;
  pose: Pose;
  compact: boolean;
  delayMs: number;
  paused: boolean;
}

/** One athlete and their own bar. The run is CSS; only the pose follows the clock. */
const Lane = memo(function Lane({ player, ok, answer, value, pose, compact, delayMs, paused }: LaneProps) {
  const run: CSSProperties = { animationDelay: `${delayMs}ms`, animationDuration: `${RUN_MS}ms`, animationPlayState: paused ? "paused" : "running" };
  return (
    <li className={`lane ${ok ? "ok" : "fail"}`}>
      <div className="lane-pit" aria-hidden="true">
        <i className="post left" /><i className="post right" />
        <i className="lane-bar" style={run} />
        <div className="lane-runner" style={run}><Avatar avatar={player.avatar} pose={pose} /></div>
      </div>
      <p className="lane-name">
        {/* Shown when the lanes are too small for the words below: a mark, not only a colour. */}
        <span className="lane-mark" aria-hidden="true">{ok ? "✓ " : "✕ "}</span>
        {player.name}
      </p>
      <p className="lane-verdict">
        <span aria-hidden="true">{ok ? "✓ " : "✕ "}</span>{ok ? fi.raise.cleared : fi.raise.fell}
      </p>
      <p className="lane-answer">{answer ?? fi.raise.noAnswer}{!compact && value ? ` · ${value}` : ""}</p>
    </li>
  );
});

/**
 * As large as they can be: the columns that give the widest lanes in a space of 1840 × 700
 * stage pixels, a lane being about as tall as wide.
 */
function laneColumns(count: number): number {
  let best = { columns: 1, width: 0 };
  for (let columns = 1; columns <= Math.max(1, count); columns++) {
    const rows = Math.ceil(count / columns);
    const width = Math.min(1840 / columns, 700 / rows / 0.95);
    if (width > best.width) best = { columns, width };
  }
  return best.columns;
}

export function RaiseJumps({ view }: { view: HostView }) {
  const raise = view.raise!;
  const q = view.question!;
  const jumps = raise.jumps!;
  const players = new Map(view.players.map((p) => [p.id, p]));
  const t = useShowClock(raise.elapsedMs, !view.paused, raise);
  const local = (t - RUN_DELAY_MS) / RUN_MS;
  // The delay is fixed when the view arrives, so that the CSS run is not restarted on every frame.
  const delayMs = useMemo(() => RUN_DELAY_MS - raise.elapsedMs, [raise]);
  const poseFor = (ok: boolean): Pose =>
    local < 0.1 ? "wait" : local < 0.75 ? (ok || local < 0.5 ? "jump" : "knock") : ok ? "celebrate" : "rub";

  const cleared = jumps.filter((j) => j.ok).length;
  useCue("run", sounds.jump, RUN_DELAY_MS);
  useCue(jumps.some((j) => !j.ok) ? "knock" : null, sounds.knock, RUN_DELAY_MS + RUN_MS * 0.5);
  useCue(cleared > 0 ? "cheer" : null, sounds.cheer, RUN_DELAY_MS + RUN_MS * 0.8);

  const jumping = new Set(jumps.map((j) => j.playerId));
  const resting = view.players.filter((p) => !jumping.has(p.id));
  const columns = laneColumns(jumps.length);
  const rows = Math.ceil(jumps.length / columns);
  const compact = jumps.length > COMPACT;
  const over = raise.level >= raise.bars.length - 1 || cleared === 0;
  const bench = useRef<HTMLDivElement>(null);
  return (
    <div className="screen-host raise-screen raise-jumps">
      <RoundHeader view={view} />
      <p className="reveal-question">{q.text}</p>
      <p className="reveal-bar">
        <span aria-hidden="true">{q.direction === "max" ? "▼ " : "▲ "}</span>
        {q.direction === "max" ? fi.reveal.atMost : fi.reveal.atLeast} <strong>{q.bar}</strong>
      </p>
      <ul
        className={`lanes ${compact ? "compact" : ""} ${rows > 3 ? "tight" : ""}`}
        style={{ "--columns": columns, "--rows": rows } as CSSProperties}
      >
        {jumps.map((j) => (
          <Lane
            key={j.playerId} player={players.get(j.playerId)!} ok={j.ok} answer={j.answer} value={j.value}
            pose={poseFor(j.ok)} compact={compact} delayMs={delayMs} paused={view.paused}
          />
        ))}
      </ul>
      {rows <= 3 && <Bench players={resting} bench={bench} />}
      <footer className="raise-foot">
        <p className="raise-next">{over ? fi.raise.over : fi.raise.nextBar(raise.bars[raise.level + 1]!)}</p>
        <p className="source">{fi.reveal.source(raise.source.name, raise.source.date)} · {raise.definition}</p>
      </footer>
    </div>
  );
}
