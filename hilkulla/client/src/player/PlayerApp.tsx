import { useCallback, useEffect, useRef, useState } from "react";
import { randomAvatar } from "../../../shared/avatar.ts";
import { formatNumber } from "../../../shared/format.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import type { Breakdown, PlayerView } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { random, randomToken, request, storage, useRemaining, useSocket } from "../net.ts";
import { Button } from "../ui/common.tsx";
import { Answer } from "./Answer.tsx";
import { Audience } from "./Audience.tsx";
import { Join, type Profile } from "./Join.tsx";
import { Raise } from "./Raise.tsx";
import { Topic } from "./Topic.tsx";
import "../styles/player.css";

type Gone = "kicked" | "replaced" | "closed";

function deviceToken(): string {
  let token = storage.get<string>("token");
  if (!token) storage.set("token", (token = randomToken()));
  return token;
}

/** Keeps the page inside the area the on-screen keyboard leaves visible (iOS overlays it). */
function useVisibleViewport() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const apply = () => {
      const height = vv?.height ?? window.innerHeight;
      root.style.setProperty("--vvh", `${height}px`);
      root.style.setProperty("--vvtop", `${vv?.offsetTop ?? 0}px`);
      root.classList.toggle("keyboard", height < 600);
    };
    apply();
    vv?.addEventListener("resize", apply);
    vv?.addEventListener("scroll", apply);
    window.addEventListener("resize", apply);
    return () => {
      vv?.removeEventListener("resize", apply);
      vv?.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
    };
  }, []);
}

export function PlayerApp({ initialCode }: { initialCode: string }) {
  useVisibleViewport();
  const { socket, online } = useSocket();
  const [token] = useState(deviceToken);
  const [code, setCode] = useState(initialCode || (storage.get<string>("room") ?? ""));
  const [profile, setProfile] = useState<Profile>(
    () => storage.get<Profile>("profile") ?? { name: "", avatar: randomAvatar(random) },
  );
  const [view, setView] = useState<PlayerView | null>(null);
  const [gone, setGone] = useState<Gone | null>(null);
  const [editing, setEditing] = useState(false);
  const [joining, setJoining] = useState(false);
  const joined = useRef(false);
  const latest = useRef({ code, profile });
  latest.current = { code, profile };
  const remainingMs = useRemaining(view);

  const join = useCallback(
    async (who: Profile, room: string): Promise<string | null> => {
      const ack = await request(socket, "player:join", { code: room, token, name: who.name, avatar: who.avatar });
      if (!ack.ok) {
        if (ack.error === "not-found" || ack.error === "kicked") {
          storage.set("room", null);
          joined.current = false;
          setView(null);
        }
        return ack.error;
      }
      joined.current = true;
      storage.set("profile", who);
      storage.set("room", room);
      setProfile(who);
      setCode(room);
      setGone(null);
      window.history.replaceState(null, "", `/liity/${room}`);
      return null;
    },
    [socket, token],
  );

  useEffect(() => {
    // Automatic return: after a locked screen, a reload or a lost network.
    const rejoin = async () => {
      const { code: room, profile: who } = latest.current;
      if (!room || !who.name || storage.get("room") !== room) return;
      setJoining(true);
      await join(who, room);
      setJoining(false);
    };
    const onView = (next: PlayerView) => setView(next);
    const onGone = ({ reason }: { reason: Gone }) => {
      joined.current = false;
      if (reason !== "replaced") storage.set("room", null);
      setGone(reason);
      setView(null);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && socket.connected && joined.current) void rejoin();
    };
    socket.on("connect", rejoin);
    socket.on("player:view", onView);
    socket.on("player:gone", onGone);
    document.addEventListener("visibilitychange", onVisible);
    if (socket.connected) void rejoin();
    return () => {
      socket.off("connect", rejoin);
      socket.off("player:view", onView);
      socket.off("player:gone", onGone);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [socket, join]);

  async function saveProfile(next: Profile): Promise<string | null> {
    const ack = await request(socket, "player:profile", { name: next.name, avatar: next.avatar });
    if (!ack.ok) return ack.error;
    setProfile(next);
    storage.set("profile", next);
    setEditing(false);
    return null;
  }

  async function leave() {
    await request(socket, "player:leave");
    joined.current = false;
    storage.set("room", null);
    setView(null);
  }

  function screen() {
    if (gone) {
      return (
        <div className="screen center">
          <h2>{fi.player[gone]}</h2>
          {gone !== "closed" && gone !== "kicked" && (
            <Button className="primary big" onClick={() => join(profile, code)}>{fi.player.rejoin}</Button>
          )}
          {gone !== "replaced" && (
            <Button className="quiet" onClick={() => { setGone(null); setCode(""); }}>{fi.join.title}</Button>
          )}
        </div>
      );
    }
    if (!view) {
      if (joining) return <div className="screen center"><p>{fi.common.connecting}</p></div>;
      return <Join key={code} initial={profile} code={code} onSubmit={join} />;
    }
    if (editing && view.phase === "lobby") {
      return <Join initial={profile} code={null} onSubmit={saveProfile} onCancel={() => setEditing(false)} />;
    }
    return <Game view={view} remainingMs={remainingMs} socket={socket} onEdit={() => setEditing(true)} onLeave={leave} />;
  }

  return (
    <main className="player">
      {!online && <p className="offline" role="alert">{fi.common.offline}</p>}
      {view?.paused && <p className="offline paused">{fi.common.paused}</p>}
      {screen()}
    </main>
  );
}

function Game({ view, remainingMs, socket, onEdit, onLeave }: {
  view: PlayerView;
  remainingMs: number | null;
  socket: ReturnType<typeof useSocket>["socket"];
  onEdit: () => void;
  onLeave: () => void;
}) {
  const { me, question, phase } = view;
  const header = (
    <header className="me">
      <div className="me-avatar"><Avatar avatar={me.avatar} /></div>
      <span className="me-name">{me.name}</span>
      <span className="me-score">{formatNumber(me.score)} {fi.common.points}</span>
    </header>
  );

  if (phase === "answering" && view.answer) {
    return <Answer key={question!.id} view={view} socket={socket} remainingMs={remainingMs} />;
  }

  if (phase === "lobby") {
    return (
      <div className="screen center">
        <div className="hero"><Avatar avatar={me.avatar} /></div>
        <h2>{fi.player.in}</h2>
        <p className="big-name">{me.name}</p>
        <p>{fi.player.waitStart}</p>
        <Button className="secondary" onClick={onEdit}>{fi.player.edit}</Button>
        <Button className="quiet" onClick={onLeave}>{fi.player.leave}</Button>
      </div>
    );
  }

  if (phase === "intro") {
    return (
      <div className="screen center">
        <div className="hero"><Avatar avatar={me.avatar} /></div>
        <h2>{fi.player.watchIntro}</h2>
      </div>
    );
  }

  if (phase === "topic" && view.topic) {
    return <Topic key={view.topic.number} view={view} socket={socket} remainingMs={remainingMs} />;
  }

  if (view.raise) return <Raise view={view} socket={socket} header={header} />;

  if (phase === "question") {
    return (
      <div className="screen">
        {header}
        <p className="round">{question!.practice ? fi.common.practice : fi.common.round(question!.number, question!.total)}</p>
        {question!.double && <p className="badge">{fi.common.double}</p>}
        {view.golden && <p className="golden-badge">★ {fi.topic.badge}</p>}
        <p className="question-text large">{question!.text}</p>
        {question!.definition && <p className="definition">{question!.definition}</p>}
        <p className="hint">{fi.player.readFirst}</p>
      </div>
    );
  }

  if (phase === "podium") {
    return (
      <div className="screen center">
        <div className="hero"><Avatar avatar={me.avatar} pose={me.rank <= 3 ? "celebrate" : "wait"} /></div>
        <h2>{fi.player.finalRank(me.rank)}</h2>
        <p className="big-name">{formatNumber(me.score)} {fi.common.points}</p>
        {view.awards.map((a) => (
          <p key={a.id} className="award">
            <strong>{fi.podium.awards[a.id].title}</strong> {a.detail}
          </p>
        ))}
      </div>
    );
  }

  return (
    <div className="screen">
      {header}
      <Audience view={view} socket={socket}>{view.result ? <Result view={view} /> : null}</Audience>
    </div>
  );
}

const PARTS: (keyof Omit<Breakdown, "total">)[] = [
  "base", "bestOfRound", "perfect", "spacing", "slow", "rejected", "doubled",
];

function Result({ view }: { view: PlayerView }) {
  const { result, me } = view;
  if (!result) return null;
  const { breakdown, cleared, practice, final } = result;
  return (
    <section className="result" aria-live="polite">
      <div className="hero"><Avatar avatar={me.avatar} pose={cleared ? "celebrate" : result.name ? "rub" : "wait"} /></div>
      {result.name ? (
        <>
          <p className={`outcome-line ${cleared ? "good" : "bad"}`}><span aria-hidden="true">{cleared ? "✓ " : "✕ "}</span>{result.name}</p>
          <p className="result-value">{result.value} <span className="diff">{result.difference}</span></p>
          {result.compare && <p className="result-compare">{fi.reveal.compare(result.compare)}</p>}
          {!practice && <p className="gained">{fi.player.gained(formatNumber(breakdown?.total ?? 0))}</p>}
        </>
      ) : (
        <p className="outcome-line">{fi.player.noAnswer}</p>
      )}
      {practice && <p className="hint">{fi.player.practiceDone}</p>}
      {breakdown && (
        <dl className="breakdown">
          {PARTS.filter((k) => breakdown[k] !== 0).map((k) => (
            <div key={k}>
              <dt>{fi.player.breakdown[k === "doubled" && result.golden ? "golden" : k]}</dt>
              <dd>{formatNumber(breakdown[k])}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* Ranks would give away how the others did, so they wait for the end of the show. */}
      {final && !practice && (
        <>
          <p className="standing">{fi.player.rank(me.rank, me.players)}</p>
          <p className="standing-gap">
            {me.ahead ? fi.player.ahead(formatNumber(me.ahead.points), me.ahead.name) : me.rank === 1 && me.score > 0 ? fi.player.leading : ""}
          </p>
        </>
      )}
    </section>
  );
}
