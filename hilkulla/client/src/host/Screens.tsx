import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { formatNumber } from "../../../shared/format.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import type { HostCommand, HostView, Standing } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { Button, TimeBar } from "../ui/common.tsx";
import { URGENT_MS } from "./useSounds.ts";

/** Above this many the athletes are listed as compact rows instead. */
const CROWD = 24;

/** Borders, padding and the name under a character. */
const CARD_CHROME = 92;

/**
 * As big as the players allow: the number of rows that gives the largest characters in the
 * space that is left under the question. The space is measured, since questions wrap.
 */
export function useAthleteSize(players: number) {
  const [space, setSpace] = useState<{ width: number; height: number } | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((list: HTMLUListElement | null) => {
    observer.current?.disconnect();
    if (!list) return;
    // clientWidth and clientHeight are stage pixels: the stage's scaling does not change them.
    observer.current = new ResizeObserver(() => setSpace({ width: list.clientWidth, height: list.clientHeight }));
    observer.current.observe(list);
  }, []);
  if (!space) return { ref, style: undefined };
  let best = { card: 150, figure: 0 };
  for (let rows = 1; rows <= 3; rows++) {
    const columns = Math.ceil(players / rows);
    const card = Math.min((space.width - (columns - 1) * 16) / columns, 420);
    const figure = Math.min((space.height - (rows - 1) * 16) / rows - CARD_CHROME, card * 1.25);
    if (figure > best.figure) best = { card: Math.min(card, Math.max(150, figure)), figure };
  }
  return { ref, style: { "--card": `${Math.floor(best.card)}px`, "--figure": `${Math.floor(best.figure)}px` } as CSSProperties };
}

export function RoundHeader({ view }: { view: HostView }) {
  const q = view.question!;
  return (
    <header className="round-header">
      <span className="round">{q.practice ? fi.common.practice : fi.common.round(q.number, q.total)}</span>
      <span className="dataset">{q.dataset}</span>
      {q.double && <span className="badge">{fi.common.double}</span>}
      {q.contest && <span className="badge">{fi.raise.title}</span>}
      {view.raise && view.raise.level >= 0 && <span className="round">{fi.raise.level(view.raise.level + 1, view.raise.bars.length)}</span>}
      {view.golden > 0 && <span className="golden-count">★ {fi.topic.goldenCount(view.golden)}</span>}
    </header>
  );
}

function Question({ view }: { view: HostView }) {
  const q = view.question!;
  return (
    <>
      <h1 className={`question ${q.text.length > 80 ? "long" : ""}`}>{q.text}</h1>
      {q.definition && <p className="definition">{q.definition}</p>}
    </>
  );
}

export function QuestionScreen({ view, remainingMs }: { view: HostView; remainingMs: number | null }) {
  return (
    <div className="screen-host question-screen">
      <RoundHeader view={view} />
      <Question view={view} />
      <p className="get-ready">{fi.host.getReady}</p>
      <p className="ready-count" aria-hidden="true">{Math.ceil((remainingMs ?? 0) / 1000)}</p>
    </div>
  );
}

export function AnsweringScreen({ view, remainingMs }: { view: HostView; remainingMs: number | null }) {
  const done = view.players.filter((p) => p.status === "done").length;
  const urgent = remainingMs !== null && remainingMs <= URGENT_MS;
  const athletes = useAthleteSize(view.players.length);
  return (
    <div className="screen-host answering-screen">
      <RoundHeader view={view} />
      <Question view={view} />
      <TimeBar remainingMs={remainingMs ?? 0} totalMs={view.settings.answerSeconds * 1000} />
      <p className="answered">
        {fi.host.answerNow} <strong>{fi.host.answered(done, view.players.length)}</strong>
      </p>
      <ul
        ref={athletes.ref}
        className={`athletes ${view.players.length > CROWD ? "crowded" : ""}`}
        style={view.players.length > CROWD ? undefined : athletes.style}
      >
        {view.players.map((p) => (
          <li key={p.id} className={`athlete ${p.status ?? ""} ${p.connected ? "" : "away"}`}>
            <Avatar avatar={p.avatar} pose={p.status === "done" ? "done" : urgent ? "nervous" : "think"} />
            <span className="athlete-name">{p.name}</span>
            <span className="athlete-status">{!p.connected ? "⚠" : p.status === "done" ? "✓" : "…"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const ROW = 119;
const TOP = 5;
/** The rows stand in the old order this long, then trade places while the points run up. */
const HOLD_MS = 700;
const COUNT_MS = 1400;

/** 0 → 1 once, after a moment; straight to 1 when motion is unwanted. */
function useProgress(): number {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [progress, setProgress] = useState(still ? 1 : 0);
  useEffect(() => {
    if (still) return;
    let frame = 0;
    const start = performance.now() + HOLD_MS;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
      setProgress(p);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [still]);
  return progress;
}

/** Where each of the shown rows stood before this round. */
function previousPlaces(standings: Standing[]): Map<string, number> {
  const before = [...standings].sort((a, b) => b.score - b.gained - (a.score - a.gained) || a.name.localeCompare(b.name, "fi"));
  return new Map(before.map((s, i) => [s.id, i]));
}

export function ScoreboardScreen({ view }: { view: HostView }) {
  const top = view.standings.slice(0, TOP);
  const rest = view.standings.length - top.length;
  const places = previousPlaces(view.standings);
  const progress = useProgress();
  const moved = progress > 0;
  const eased = 1 - (1 - progress) ** 3;
  return (
    <div className="screen-host scoreboard-screen">
      <RoundHeader view={view} />
      <h1 className="board-title">{fi.scoreboard.title}</h1>
      <ol className="board">
        {top.map((s, i) => (
          <li
            key={s.id}
            className={moved ? "moved" : ""}
            // Somebody who was further down than the board rises from below it.
            style={{ transform: moved ? "none" : `translateY(${(Math.min(places.get(s.id)!, TOP) - i) * ROW}px)` }}
          >
            <span className="board-rank">{moved ? s.rank : s.rank + s.change}</span>
            <span className="board-avatar"><Avatar avatar={s.avatar} /></span>
            <span className="board-name">{s.name}</span>
            <span className={`board-change ${!moved ? "" : s.change > 0 ? "up" : s.change < 0 ? "down" : ""}`}>
              <span aria-hidden="true">{!moved ? "" : s.change > 0 ? `▲ ${s.change}` : s.change < 0 ? `▼ ${-s.change}` : "—"}</span>
              <span className="visually-hidden">
                {s.change > 0 ? fi.scoreboard.up(s.change) : s.change < 0 ? fi.scoreboard.down(-s.change) : fi.scoreboard.same}
              </span>
            </span>
            <span className="board-gained">+{formatNumber(s.gained)}</span>
            <span className="board-score">{formatNumber(Math.round(s.score - s.gained * (1 - eased)))}</span>
          </li>
        ))}
      </ol>
      {rest > 0 && <p className="board-rest">{fi.scoreboard.others(rest)}</p>}
    </div>
  );
}

export function PodiumScreen({ view, send }: { view: HostView; send: (c: HostCommand) => void }) {
  const top = view.standings.slice(0, 3);
  const byId = new Map(view.players.map((p) => [p.id, p]));
  // Silver, gold, bronze: the winner stands in the middle.
  const order = [top[1], top[0], top[2]];
  return (
    <div className="screen-host podium-screen">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 89) % 100}%`, background: ["#ffca3a", "#fbf6ea", "#4a90ff", "#f07ba5"][i % 4], animationDelay: `${-(i * 0.37) % 3.4}s` }} />
        ))}
      </div>
      <h1 className="board-title">{fi.podium.title}</h1>
      <div className="podium">
        {order.map((s, i) =>
          s ? (
            <div key={s.id} className={`step step-${[2, 1, 3][i]}`}>
              <div className="step-avatar"><Avatar avatar={s.avatar} pose="celebrate" /></div>
              <p className="step-name">{s.name}</p>
              <p className="step-score">{formatNumber(s.score)} {fi.common.points}</p>
              <p className="step-block">{s.rank}</p>
            </div>
          ) : <div key={i} className="step empty" />,
        )}
      </div>
      <ul className="awards">
        {view.awards.map((a) => {
          const player = byId.get(a.playerId);
          return (
            <li key={a.id}>
              <span className="award-title">{fi.podium.awards[a.id].title}</span>
              <span className="award-winner">{player && <Avatar avatar={player.avatar} />}{player?.name}</span>
              <span className="award-text">{fi.podium.awards[a.id].text}: {a.detail}</span>
            </li>
          );
        })}
      </ul>
      <div className="podium-actions">
        <Button className="primary" onClick={() => send({ type: "next" })}>{fi.podium.again}</Button>
        <Button className="secondary" onClick={() => send({ type: "toLobby" })}>{fi.podium.toLobby}</Button>
      </div>
    </div>
  );
}
