import { useCallback, useEffect, useRef, useState } from "react";
import { fi } from "../../../shared/i18n/fi.ts";
import { DEFAULT_SETTINGS, type HostCommand, type HostView, type Settings } from "../../../shared/protocol.ts";
import { request, storage, useRemaining, useSocket } from "../net.ts";
import { Controls, PlayersDialog } from "./Controls.tsx";
import { Intro } from "./Intro.tsx";
import { lightFor } from "./light.ts";
import { Lobby } from "./Lobby.tsx";
import { RaiseAnswering, RaiseIntro, RaiseJumps } from "./Raise.tsx";
import { Reveal } from "./Reveal.tsx";
import { AnsweringScreen, PodiumScreen, QuestionScreen, ScoreboardScreen } from "./Screens.tsx";
import { useStageScale } from "./stage.ts";
import { TopicScreen } from "./Topic.tsx";
import { useGameSounds } from "./useSounds.ts";
import { isMuted, setMuted, unlockAudio } from "../audio/sound.ts";
import "../styles/host.css";

/** Fields that keep their own keys. The volume slider is not one of them. */
const TYPING = "input:not([type=range]), textarea, select";

interface Session {
  code: string;
  hostToken: string;
}

export function HostApp() {
  const { socket, online } = useSocket();
  const [view, setView] = useState<HostView | null>(null);
  const [dialog, setDialog] = useState<"players" | "quit" | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const remainingMs = useRemaining(view);
  const scale = useStageScale();
  useGameSounds(view, remainingMs);
  const latest = useRef(view);
  latest.current = view;

  const createRoom = useCallback(async () => {
    const ack = await request<Session>(socket, "host:create");
    if (!ack.ok) return;
    storage.set("host", { code: ack.code, hostToken: ack.hostToken });
    const saved = storage.get<Partial<Settings>>("settings");
    // A new room starts with the lesson on, whatever the last one ended with.
    if (saved) {
      const settings = { ...DEFAULT_SETTINGS, ...saved, practice: true };
      await request(socket, "host:command", { type: "settings", settings });
    }
  }, [socket]);

  useEffect(() => {
    // Only the browser that created a room holds its token, so only it can steer.
    const enter = async () => {
      const session = storage.get<Session>("host");
      if (session) {
        const ack = await request(socket, "host:resume", session);
        if (ack.ok) return;
      }
      await createRoom();
    };
    const onView = (next: HostView) => setView(next);
    socket.on("connect", enter);
    socket.on("host:view", onView);
    if (socket.connected) void enter();
    return () => {
      socket.off("connect", enter);
      socket.off("host:view", onView);
    };
  }, [socket, createRoom]);

  const toggleMute = useCallback(() => {
    unlockAudio();
    setMuted(!isMuted());
    setMutedState(isMuted());
  }, []);

  const send = useCallback(
    (command: HostCommand) => {
      unlockAudio();
      if (command.type === "settings") storage.set("settings", command.settings);
      void request(socket, "host:command", command);
    },
    [socket],
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest(TYPING)) return;
      if (event.code === "Space") {
        // Space always means "next", whichever button happens to have focus.
        event.preventDefault();
        if (!event.repeat && latest.current) send({ type: "next" });
      } else if (event.key === "p") send({ type: latest.current?.paused ? "resume" : "pause" });
      else if (event.key === "f") toggleFullscreen();
      else if (event.key === "m") toggleMute();
      else if (event.key === "Escape") setDialog(null);
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === "Space" && !(event.target as HTMLElement).closest(TYPING)) event.preventDefault();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [send, toggleFullscreen, toggleMute]);

  function screen(v: HostView) {
    switch (v.phase) {
      case "lobby": return <Lobby view={v} send={send} />;
      case "intro": return <Intro view={v} />;
      case "topic": return <TopicScreen view={v} remainingMs={remainingMs} />;
      case "question":
        return v.raise ? <RaiseIntro view={v} remainingMs={remainingMs} /> : <QuestionScreen view={v} remainingMs={remainingMs} />;
      case "answering":
        return v.raise
          ? <RaiseAnswering view={v} remainingMs={remainingMs} socket={socket} />
          : <AnsweringScreen view={v} remainingMs={remainingMs} />;
      case "reveal":
        return v.raise
          ? <RaiseJumps key={v.question!.id} view={v} />
          : <Reveal key={v.question!.id} view={v} send={send} socket={socket} />;
      case "scoreboard": return <ScoreboardScreen view={v} />;
      case "podium": return <PodiumScreen view={v} send={send} />;
    }
  }

  return (
    <main className="host">
      <div className="stage" data-light={view ? lightFor(view) : "morning"} style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {view ? (
          <>
            {screen(view)}
            <Controls
              view={view}
              send={send}
              onPlayers={() => setDialog("players")}
              onQuit={() => setDialog("quit")}
              onNewRoom={createRoom}
              onFullscreen={toggleFullscreen}
              muted={muted}
              onMute={toggleMute}
            />
            {dialog && <PlayersDialog kind={dialog} view={view} send={send} onClose={() => setDialog(null)} />}
            {view.paused && <div className="banner">{fi.common.paused}</div>}
          </>
        ) : (
          <div className="boot">{fi.common.connecting}</div>
        )}
        {!online && <div className="banner bad" role="alert">{fi.host.disconnected} {fi.common.offline}</div>}
      </div>
    </main>
  );
}
