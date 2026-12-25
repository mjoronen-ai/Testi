import { formatNumber } from "../../../shared/format.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import type { HostCommand, HostView } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { Button, TimeBar } from "../ui/common.tsx";
import { URGENT_MS } from "./useSounds.ts";

function RoundHeader({ view }: { view: HostView }) {
  const q = view.question!;
  return (
    <header className="round-header">
      <span className="round">{q.practice ? fi.common.practice : fi.common.round(q.number, q.total)}</span>
      <span className="dataset">{q.dataset}</span>
      {q.double && <span className="badge">{fi.common.double}</span>}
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
  return (
    <div className="screen-host answering-screen">
      <RoundHeader view={view} />
      <Question view={view} />
      <TimeBar remainingMs={remainingMs ?? 0} totalMs={view.settings.answerSeconds * 1000} />
      <p className="answered">
        {fi.host.answerNow} <strong>{fi.host.answered(done, view.players.length)}</strong>
      </p>
      <ul className={`athletes ${view.players.length > 24 ? "crowded" : ""}`}>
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

export function ScoreboardScreen({ view }: { view: HostView }) {
  const top = view.standings.slice(0, 5);
  const rest = view.standings.length - top.length;
  return (
    <div className="screen-host scoreboard-screen">
      <RoundHeader view={view} />
      <h1 className="board-title">{fi.scoreboard.title}</h1>
      <ol className="board">
        {top.map((s) => (
          <li key={s.id}>
            <span className="board-rank">{s.rank}</span>
            <span className="board-avatar"><Avatar avatar={s.avatar} /></span>
            <span className="board-name">{s.name}</span>
            <span className={`board-change ${s.change > 0 ? "up" : s.change < 0 ? "down" : ""}`}>
              {s.change > 0 ? `▲ ${s.change}` : s.change < 0 ? `▼ ${-s.change}` : "—"}
              <span className="visually-hidden">
                {s.change > 0 ? fi.scoreboard.up(s.change) : s.change < 0 ? fi.scoreboard.down(-s.change) : fi.scoreboard.same}
              </span>
            </span>
            <span className="board-gained">+{formatNumber(s.gained)}</span>
            <span className="board-score">{formatNumber(s.score)}</span>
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
