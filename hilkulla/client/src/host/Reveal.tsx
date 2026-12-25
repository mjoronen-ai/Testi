import { useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import type { Socket } from "socket.io-client";
import { formatNumber } from "../../../shared/format.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import type { HostCommand, HostView, RevealJump } from "../../../shared/protocol.ts";
import { revealTimeline, SUSPENSE_MS } from "../../../shared/reveal.ts";
import { sounds } from "../audio/sound.ts";
import { Avatar, type Pose } from "../avatar/Avatar.tsx";
import { request } from "../net.ts";
import { Button } from "../ui/common.tsx";
import "../styles/reveal.css";

const REJECT_MS = 900;
/** Athletes drawn for one group; more than this are only listed by name. */
const MAX_TOGETHER = 5;
/** Names longer than this are set smaller, and may wrap, so that they stay whole. */
const LONG_CARD_NAME = 28;
const LONG_TALLY_NAME = 17;
const TALLY_HEIGHT = 690;

/** Milliseconds into the show: the server's figure, then counted locally. */
function useShowClock(view: HostView): number {
  const reveal = view.reveal!;
  const [, frame] = useReducer((n: number) => n + 1, 0);
  const anchor = useMemo(() => ({ at: performance.now() }), [reveal]);
  useEffect(() => {
    if (reveal.done || view.paused) return;
    const id = window.setInterval(frame, 40);
    return () => window.clearInterval(id);
  }, [reveal.done, view.paused]);
  if (reveal.done) return Number.POSITIVE_INFINITY;
  return reveal.elapsedMs + (view.paused ? 0 : performance.now() - anchor.at);
}

/** Plays `sound` once when `key` first becomes non-null. */
function useCue(key: string | null, sound: () => void, delayMs = 0) {
  const played = useRef(new Set<string>());
  useEffect(() => {
    if (key === null || played.current.has(key)) return;
    played.current.add(key);
    const id = window.setTimeout(sound, delayMs);
    return () => window.clearTimeout(id);
  }, [key]);
}

const lastStarted = (times: number[], t: number) => times.filter((at) => at <= t).length - 1;

export function Reveal({ view, send, socket }: { view: HostView; send: (c: HostCommand) => void; socket: Socket }) {
  const reveal = view.reveal!;
  const question = view.question!;
  const limbo = question.direction === "max";
  const timeline = useMemo(() => revealTimeline(reveal.rejected.length, reveal.jumps.length), [reveal.rejected.length, reveal.jumps.length]);
  const t = useShowClock(view);
  const outro = reveal.done || t >= timeline.outroAt;
  const players = new Map(view.players.map((p) => [p.id, p]));

  const rejectNow = lastStarted(timeline.rejectAt, t);
  const jumpNow = lastStarted(timeline.jumpAt, t);
  const jumping = jumpNow >= 0;
  const bestIndex = reveal.jumps.length - 1;
  const suspense = !outro && bestIndex >= 0 && jumpNow < bestIndex && t >= timeline.jumpAt[bestIndex]! - SUSPENSE_MS;

  useCue("intro", sounds.rise);
  useCue(!outro && !jumping && rejectNow >= 0 ? `r${rejectNow}` : null, sounds.knock, 380);
  useCue(!outro && jumping ? `j${jumpNow}` : null, sounds.jump, 200);
  useCue(!outro && jumping ? `l${jumpNow}` : null, jumpNow === bestIndex ? sounds.best : sounds.land, timeline.jumpMs);
  useCue(outro && reveal.jumps.length > 0 ? "cheer" : null, reveal.jumps.at(-1)?.perfect ? sounds.perfect : sounds.cheer);

  const current: { jump: RevealJump | null; fallen: number | null } = {
    jump: jumping ? reveal.jumps[jumpNow]! : null,
    fallen: !jumping && rejectNow >= 0 ? rejectNow : null,
  };

  const landed = outro ? reveal.jumps : reveal.jumps.filter((_, i) => t >= timeline.jumpAt[i]! + timeline.jumpMs * 0.8);
  const dropped = outro ? reveal.rejected : reveal.rejected.filter((_, i) => t >= timeline.rejectAt[i]! + 400);

  /** Everyone of one group who is currently moving. */
  function athletes(ids: string[], kind: "clear" | "fail", local: number, style: CSSProperties, key: string) {
    return ids.slice(0, MAX_TOGETHER).map((id, i) => {
      const player = players.get(id);
      if (!player) return null;
      const duration = kind === "clear" ? timeline.jumpMs : REJECT_MS;
      const p = local / duration;
      const pose: Pose =
        kind === "fail" ? (p < 0.45 ? (limbo ? "limbo" : "jump") : "knock")
        : limbo ? (p < 0.85 ? "limbo" : "celebrate")
        : p < 0.3 ? "wait" : p < 0.9 ? "jump" : "celebrate";
      return (
        <div
          key={`${key}-${id}`}
          className={`jumper ${limbo ? "limbo" : "high"} ${kind}`}
          style={{ ...style, "--lag": i, animationDuration: `${duration}ms` } as CSSProperties}
        >
          <div className="jumper-body" style={{ animationDuration: `${duration}ms` }}>
            <Avatar avatar={player.avatar} pose={pose} />
          </div>
        </div>
      );
    });
  }

  const moving: React.ReactNode[] = [];
  if (!outro) {
    if (!jumping) {
      reveal.rejected.forEach((r, i) => {
        const local = t - timeline.rejectAt[i]!;
        if (local >= 0 && (local < REJECT_MS || i === rejectNow)) {
          moving.push(...athletes(r.playerIds, "fail", local, {}, `r${i}`));
        }
      });
    }
    reveal.jumps.forEach((j, i) => {
      const local = t - timeline.jumpAt[i]!;
      if (local >= 0 && (local < timeline.jumpMs || i === jumpNow)) {
        const style = { "--clearance": j.clearance } as CSSProperties;
        moving.push(...athletes(j.players.map((p) => p.id), "clear", local, style, `j${i}`));
      }
    });
  }

  const winners = reveal.jumps.at(-1);
  const names = (ids: string[], max = 4) => {
    const list = ids.map((id) => players.get(id)?.name ?? "").filter(Boolean);
    return list.length > max ? `${list.slice(0, max).join(", ")} +${list.length - max}` : list.join(", ");
  };
  const card = current.jump ?? (current.fallen !== null ? reveal.rejected[current.fallen]! : null);
  const failedCard = current.jump === null;
  const nameClass = (base: string, name: string, limit: number) => (name.length > limit ? `${base} long` : base);
  // The tally switches to one line per answer when two lines each would not fit.
  const compact = [...reveal.jumps, ...reveal.rejected]
    .reduce((height, r) => height + (r.name.length > LONG_TALLY_NAME ? 105 : 88), 0) > TALLY_HEIGHT;

  return (
    <div className="screen-host reveal">
      <header className="reveal-head">
        <p className="reveal-question">{question.text}</p>
        <p className="reveal-bar">
          <span aria-hidden="true">{limbo ? "▼ " : "▲ "}</span>
          {limbo ? fi.reveal.atMost : fi.reveal.atLeast} <strong>{question.bar}</strong>
        </p>
      </header>

      <div className={`arena ${limbo ? "limbo" : "high"}`}>
        <div className="upright left" />
        <div className="upright right" />
        <div className="mat" />
        <div key={current.fallen ?? "up"} className={`crossbar ${current.fallen !== null && !outro ? "falling" : ""}`} />
        <div className="ground" />

        {!outro && card && !suspense && (
          <div key={card.key} className={`call ${failedCard ? "failed" : ""}`}>
            <p className="call-verdict">{failedCard ? `✕ ${fi.reveal.knocked}` : `✓ ${limbo ? fi.reveal.under : fi.reveal.cleared}`}</p>
            <p className={nameClass("call-name", card.name, LONG_CARD_NAME)}>{card.name}</p>
            <p className="call-value">{card.value}</p>
            <p className="call-diff">{card.difference}</p>
            <p className="call-who">{names(card.playerIds)}</p>
            {current.jump?.perfect && <p className="call-perfect">★ {fi.reveal.exact}</p>}
          </div>
        )}
        {suspense && <div className="call suspense"><p className="call-name">…</p></div>}

        {moving}

        {outro && winners && winners.players.slice(0, MAX_TOGETHER).map((p, i) => {
          const player = players.get(p.id);
          return player && (
            <div key={p.id} className="winner" style={{ "--lag": i } as CSSProperties}>
              <Avatar avatar={player.avatar} pose="celebrate" />
            </div>
          );
        })}
        {outro && winners && (
          <div className="call">
            <p className="call-verdict">★ {winners.perfect ? fi.reveal.exact : fi.reveal.cleared}</p>
            <p className={nameClass("call-name", winners.name, LONG_CARD_NAME)}>{winners.name}</p>
            <p className="call-value">{winners.value}</p>
            <p className="call-diff">{winners.difference}</p>
            <p className="call-who">{names(winners.playerIds)}</p>
          </div>
        )}
        {outro && !winners && <div className="call failed"><p className="call-name">{fi.reveal.noAnswers}</p></div>}
      </div>

      <aside className="tally">
        <ol className={`tally-list ${compact ? "compact" : ""}`}>
          {[...landed].reverse().map((j) => (
            <li key={j.key} className="tally-row">
              <span className="tally-diff">{j.difference}</span>
              <span className={nameClass("tally-name", j.name, LONG_TALLY_NAME)}>{j.name}</span>
              <span className="tally-points">{formatNumber(j.players[0]!.points)}</span>
              <span className="tally-who">{names(j.playerIds, 3)}</span>
            </li>
          ))}
          {dropped.map((r) => (
            <li key={`x${r.key}`} className="tally-row failed">
              <span className="tally-diff">{r.difference}</span>
              <span className={nameClass("tally-name", r.name, LONG_TALLY_NAME)}>✕ {r.name}</span>
              <span className="tally-points">0</span>
              <span className="tally-who">{names(r.playerIds, 3)}</span>
            </li>
          ))}
        </ol>
        {outro && reveal.noAnswer.length > 0 && (
          <p className="tally-none">{fi.reveal.noAnswerList}: {names(reveal.noAnswer, 6)}</p>
        )}
        {reveal.done && view.unrecognized.length > 0 && <Unrecognized view={view} send={send} socket={socket} />}
      </aside>

      <footer className={`reveal-foot ${outro ? "show" : ""}`} aria-hidden={!outro}>
        {outro && (
          <>
            <p className="best">
              {fi.reveal.best}: <strong>{reveal.best.names.join(", ")}</strong>
              {reveal.best.more > 0 && ` ${fi.reveal.andOthers(reveal.best.more)}`} – {reveal.best.value} ({reveal.best.difference})
            </p>
            <p className="source">{fi.reveal.source(reveal.source.name, reveal.source.date)} · {reveal.definition}</p>
          </>
        )}
      </footer>
    </div>
  );
}

/** The host can say what an unrecognised spelling meant; the round is then scored again. */
function Unrecognized({ view, send, socket }: { view: HostView; send: (c: HostCommand) => void; socket: Socket }) {
  const [open, setOpen] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: string; name: string }[]>([]);
  const player = (id: string) => view.players.find((p) => p.id === id)?.name ?? "";

  async function search(q: string) {
    setQuery(q);
    if (!q.trim()) return setResults([]);
    const ack = await request<{ results: { id: string; name: string }[] }>(socket, "host:search", { q });
    if (ack.ok) setResults(ack.results);
  }

  return (
    <section className="unrecognized">
      <h3>{fi.reveal.unrecognized}</h3>
      <p>{fi.reveal.unrecognizedHelp}</p>
      <ul>
        {view.unrecognized.slice(0, 4).map((u) => (
          <li key={u.id}>
            <span>“{u.text}” <small>{player(u.playerId)}</small></span>
            <Button onClick={() => { setOpen(u.id); setResults([]); void search(u.text.slice(0, 4)); }}>{fi.reveal.merge}</Button>
            {open === u.id && (
              <div className="merge">
                <input autoFocus value={query} placeholder={fi.reveal.search} onChange={(e) => search(e.target.value)} />
                <div>
                  {results.map((r) => (
                    <Button key={r.id} onClick={() => { send({ type: "merge", unrecognizedId: u.id, entityId: r.id }); setOpen(null); }}>
                      {r.name}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
