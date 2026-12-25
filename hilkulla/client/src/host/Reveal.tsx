import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { Socket } from "socket.io-client";
import { formatNumber } from "../../../shared/format.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import type { BestAnswer, Claps, HostCommand, HostView, RevealJump } from "../../../shared/protocol.ts";
import { clapBeat, jumpDuration, REJECT_MS, revealTimeline, SUSPENSE_MS } from "../../../shared/reveal.ts";
import { sounds } from "../audio/sound.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { request } from "../net.ts";
import { Button } from "../ui/common.tsx";
import { BarLinePanel } from "./BarLine.tsx";
import { useCue, useShowClock } from "./clock.ts";
import { Jumper } from "./Jumper.tsx";
import { Stand, type Mood } from "./Stand.tsx";
import "../styles/reveal.css";

/** Athletes drawn for one group; more than this are only listed by name. */
const MAX_TOGETHER = 5;
/** Names longer than this are set smaller, and may wrap, so that they stay whole. */
const LONG_CARD_NAME = 28;
const LONG_TALLY_NAME = 17;
/** How many times the result list can tighten before rows have to be left out. */
const FIT_LEVELS = 3;

/** How long after the show the line by the bar takes over the arena. */
const LINE_DELAY_MS = 3500;
/** Claps older than this no longer keep the crowd going. */
const CLAP_MEMORY_MS = 800;

/**
 * The crowd: phones clap, the stand bounces and the host claps along on a beat that speeds
 * up before the best jump. `untilBest` says how far away that jump is.
 */
function useCrowd(socket: Socket, stand: RefObject<HTMLDivElement | null>, untilBest: () => number | null, hushed: boolean) {
  const until = useRef(untilBest);
  until.current = untilBest;
  const quiet = useRef(hushed);
  quiet.current = hushed;
  useEffect(() => {
    const recent: { at: number; players: number }[] = [];
    const heard = (claps: Claps) => recent.push({ at: performance.now(), players: claps.players });
    socket.on("host:claps", heard);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let id = 0;
    const beat = () => {
      const since = performance.now() - CLAP_MEMORY_MS;
      while (recent.length > 0 && recent[0]!.at < since) recent.shift();
      const people = Math.max(0, ...recent.map((c) => c.players));
      if (people > 0 && !quiet.current) {
        sounds.clap(people);
        if (!still.matches) {
          const height = Math.min(16, 4 + people);
          stand.current?.animate(
            [{ transform: "translateY(0)" }, { transform: `translateY(-${height}px)` }, { transform: "translateY(0)" }],
            { duration: 160, easing: "ease-out" },
          );
        }
      }
      id = window.setTimeout(beat, clapBeat(until.current()));
    };
    beat();
    return () => {
      window.clearTimeout(id);
      socket.off("host:claps", heard);
    };
  }, [socket]);
}

/**
 * Fits the result list into its column by measuring it: tighter rows step by step, and only
 * then fewer of them. `layout` changes whenever the space or the content does.
 */
function useFit(layout: string) {
  const ref = useRef<HTMLOListElement>(null);
  const [fit, setFit] = useState({ level: 0, limit: Number.POSITIVE_INFINITY });
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list || list.scrollHeight <= list.clientHeight + 1) return;
    const rows = list.querySelectorAll(".tally-row").length;
    setFit(({ level, limit }) =>
      level < FIT_LEVELS ? { level: level + 1, limit } : { level, limit: Math.max(1, Math.min(limit, rows) - 1) });
  }, [layout, fit]);
  return [ref, fit] as const;
}

const lastStarted = (times: number[], t: number) => times.filter((at) => at <= t).length - 1;

export function Reveal({ view, send, socket }: { view: HostView; send: (c: HostCommand) => void; socket: Socket }) {
  const reveal = view.reveal!;
  const question = view.question!;
  const limbo = question.direction === "max";
  const timeline = useMemo(() => revealTimeline(reveal.rejected.length, reveal.jumps.length), [reveal.rejected.length, reveal.jumps.length]);
  const clock = useShowClock(reveal.elapsedMs, !reveal.done && !view.paused, reveal);
  const t = reveal.done ? Number.POSITIVE_INFINITY : clock;
  const outro = reveal.done || t >= timeline.outroAt;
  const players = new Map(view.players.map((p) => [p.id, p]));
  const golden = new Set(reveal.golden);

  const rejectNow = lastStarted(timeline.rejectAt, t);
  const jumpNow = lastStarted(timeline.jumpAt, t);
  const jumping = jumpNow >= 0;
  const bestIndex = reveal.jumps.length - 1;
  const suspense = !outro && bestIndex >= 0 && jumpNow < bestIndex && t >= timeline.jumpAt[bestIndex]! - SUSPENSE_MS;

  useCue("intro", sounds.rise);
  useCue(!outro && !jumping && rejectNow >= 0 ? `r${rejectNow}` : null, sounds.knock, 380);
  useCue(!outro && jumping ? `j${jumpNow}` : null, sounds.jump, 200);
  const perfectBest = reveal.jumps.at(-1)?.perfect === true;
  // An exact hit gets no fanfare on landing: everything goes quiet while the bar wobbles.
  useCue(!outro && jumping && !(jumpNow === bestIndex && perfectBest) ? `l${jumpNow}` : null,
    jumpNow === bestIndex ? sounds.best : sounds.land, jumpNow >= 0 ? jumpDuration(timeline, jumpNow) : 0);
  useCue(outro && reveal.jumps.length > 0 ? "cheer" : null, reveal.jumps.at(-1)?.perfect ? sounds.perfect : sounds.cheer);

  const current: { jump: RevealJump | null; fallen: number | null } = {
    jump: jumping ? reveal.jumps[jumpNow]! : null,
    fallen: !jumping && rejectNow >= 0 ? rejectNow : null,
  };

  const landed = outro ? reveal.jumps : reveal.jumps.filter((_, i) => t >= timeline.jumpAt[i]! + jumpDuration(timeline, i) * 0.8);

  /* The moment at the bar: the narrower the best jump clears it, the more it trembles. */
  const bestLocal = bestIndex >= 0 ? t - timeline.jumpAt[bestIndex]! : -1;
  const atBar = bestLocal >= timeline.bestMs * 0.5;
  const tremble = atBar ? (perfectBest ? 16 : 2 + (1 - reveal.jumps[bestIndex]!.clearance) * 9) : 0;
  const hushed = !outro && perfectBest && bestLocal >= timeline.bestMs * 0.45;
  const dropped = outro ? reveal.rejected : reveal.rejected.filter((_, i) => t >= timeline.rejectAt[i]! + 400);

  /** Everyone of one group who is currently moving. */
  function athletes(ids: string[], kind: "clear" | "fail", local: number, clearance: number, key: string, duration = REJECT_MS) {
    return ids.slice(0, MAX_TOGETHER).map((id, i) => {
      const player = players.get(id);
      return player && (
        <Jumper
          key={`${key}-${id}`} avatar={player.avatar} kind={kind} limbo={limbo} local={local}
          duration={duration} clearance={clearance} lag={i} golden={golden.has(id)}
        />
      );
    });
  }

  const moving: React.ReactNode[] = [];
  /** Who is out on the field, and so not in their seat. */
  const away: string[] = [];
  if (!outro) {
    if (!jumping) {
      reveal.rejected.forEach((r, i) => {
        const local = t - timeline.rejectAt[i]!;
        if (local >= 0 && (local < REJECT_MS || i === rejectNow)) {
          moving.push(...athletes(r.playerIds, "fail", local, 0, `r${i}`));
          away.push(...r.playerIds);
        }
      });
    }
    reveal.jumps.forEach((j, i) => {
      const local = t - timeline.jumpAt[i]!;
      const duration = jumpDuration(timeline, i);
      if (local >= 0 && (local < duration || i === jumpNow)) {
        const ids = j.players.map((p) => p.id);
        moving.push(...athletes(ids, "clear", local, j.clearance, `j${i}`, duration));
        away.push(...ids);
      }
    });
  } else away.push(...(reveal.jumps.at(-1)?.players.map((p) => p.id) ?? []));

  const knockedFor = !jumping && rejectNow >= 0 ? t - timeline.rejectAt[rejectNow]! : -1;
  const landedFor = jumping ? t - timeline.jumpAt[jumpNow]! - jumpDuration(timeline, jumpNow) : -1;
  const mood: Mood = outro ? (reveal.jumps.length > 0 ? "cheer" : "")
    : knockedFor > 380 && knockedFor < 1400 ? "wince"
    : landedFor >= 0 && landedFor < 900 ? "cheer" : "";

  const seats = useMemo(
    () => view.players.map((p) => ({ id: p.id, avatar: p.avatar })),
    [view.players.map((p) => `${p.id}${Object.values(p.avatar).join("")}`).join()],
  );
  const stand = useRef<HTMLDivElement>(null);
  useCrowd(socket, stand, () => (outro || bestIndex < 0 ? null : timeline.jumpAt[bestIndex]! - t), hushed);

  const [showLine, setShowLine] = useState(false);
  useEffect(() => {
    if (!outro) return;
    const id = window.setTimeout(() => setShowLine(true), LINE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [outro]);

  const winners = reveal.jumps.at(-1);
  const names = (ids: string[], max = 4) => {
    // Golden jumpers carry a star, so that colour is not the only sign.
    const list = ids.map((id) => (golden.has(id) ? "★ " : "") + (players.get(id)?.name ?? "")).filter((name) => name !== "");
    return list.length > max ? `${list.slice(0, max).join(", ")} +${list.length - max}` : list.join(", ");
  };
  const card = current.jump ?? (current.fallen !== null ? reveal.rejected[current.fallen]! : null);
  const failedCard = current.jump === null;
  const nameClass = (base: string, name: string, limit: number) => (name.length > limit ? `${base} long` : base);
  const rows = [
    ...[...landed].reverse().map((j) => ({ ...j, key: j.key, failed: false, points: j.players[0]!.points })),
    ...dropped.map((r) => ({ ...r, key: `x${r.key}`, failed: true, points: 0 })),
  ];
  const [tally, fit] = useFit(`${rows.length} ${outro} ${reveal.done} ${view.unrecognized.length}`);
  const hidden = Math.max(0, rows.length - fit.limit);

  return (
    <div className="screen-host reveal">
      <header className="reveal-head">
        <p className="reveal-question">
          {question.practice && <span className="badge">{fi.reveal.practice}</span>} {question.text}
        </p>
        <p className="reveal-bar">
          <span aria-hidden="true">{limbo ? "▼ " : "▲ "}</span>
          {limbo ? fi.reveal.atMost : fi.reveal.atLeast} <strong>{question.bar}</strong>
        </p>
      </header>

      <div className={`arena ${limbo ? "limbo" : "high"} ${hushed ? "hushed" : ""}`}>
        <Stand ref={stand} players={seats} away={away.join(" ")} mood={mood} />
        <div className="upright left" />
        <div className="upright right" />
        <div className="mat" />
        <div
          key={current.fallen ?? "up"}
          className={`crossbar ${current.fallen !== null && !outro ? "falling" : atBar ? "trembling" : ""} ${perfectBest ? "exact" : ""}`}
          style={{ "--tremble": `${tremble}px` } as CSSProperties}
        />
        <div className="ground" />

        {!outro && card && !suspense && (
          <div key={card.key} className={`call ${failedCard ? "failed" : ""}`}>
            <p className="call-verdict">{failedCard ? `✕ ${fi.reveal.knocked}` : `✓ ${limbo ? fi.reveal.under : fi.reveal.cleared}`}</p>
            <p className={nameClass("call-name", card.name, LONG_CARD_NAME)}>{card.name}</p>
            <p className="call-value">{card.value}</p>
            <p className="call-diff">{card.difference}</p>
            {card.compare && <p className="call-compare">{fi.reveal.compare(card.compare)}</p>}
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
              <Avatar avatar={player.avatar} pose="celebrate" golden={golden.has(p.id)} />
            </div>
          );
        })}
        {outro && winners && (
          <div className="call">
            <p className="call-verdict">★ {winners.perfect ? fi.reveal.exact : fi.reveal.cleared}</p>
            <p className={nameClass("call-name", winners.name, LONG_CARD_NAME)}>{winners.name}</p>
            <p className="call-value">{winners.value}</p>
            <p className="call-diff">{winners.difference}</p>
            {winners.compare && <p className="call-compare">{fi.reveal.compare(winners.compare)}</p>}
            <p className="call-who">{names(winners.playerIds)}</p>
          </div>
        )}
        {outro && !winners && <div className="call failed"><p className="call-name">{fi.reveal.noAnswers}</p></div>}
        {showLine && <BarLinePanel line={reveal.line} bar={question.bar} limbo={limbo} players={view.players} />}
      </div>

      <aside className="tally">
        <ol ref={tally} className={`tally-list fit-${fit.level}`}>
          {rows.slice(0, rows.length - hidden).map((r) => (
            <li key={r.key} className={`tally-row ${r.failed ? "failed" : ""}`}>
              <span className="tally-diff">{r.difference}</span>
              <span className={nameClass("tally-name", r.name, LONG_TALLY_NAME)}>{r.failed && "✕ "}{r.name}</span>
              <span className="tally-points">{question.practice ? "" : formatNumber(r.points)}</span>
              <span className="tally-who">{names(r.playerIds, 3)}</span>
            </li>
          ))}
          {hidden > 0 && <li className="tally-more">{fi.scoreboard.others(hidden)}</li>}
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
              <Best label={fi.reveal.best} answer={reveal.best} />
              {reveal.familiar && <Best label={fi.reveal.familiar} answer={reveal.familiar} />}
            </p>
            <p className="source">{fi.reveal.source(reveal.source.name, reveal.source.date)} · {reveal.definition}</p>
          </>
        )}
      </footer>
    </div>
  );
}

function Best({ label, answer }: { label: string; answer: BestAnswer }) {
  return (
    <span className="best-answer">
      {label}: <strong>{answer.names.join(", ")}</strong>
      {answer.more > 0 && ` ${fi.reveal.andOthers(answer.more)}`} – {answer.value} ({answer.difference})
    </span>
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
