import { fi } from "../../../shared/i18n/fi.ts";
import type { HostCommand, HostView } from "../../../shared/protocol.ts";
import { Button } from "../ui/common.tsx";

interface Props {
  view: HostView;
  send: (command: HostCommand) => void;
  onPlayers: () => void;
  onQuit: () => void;
  onNewRoom: () => void;
  onFullscreen: () => void;
  muted: boolean;
  onMute: () => void;
}

export function Controls({ view, send, onPlayers, onQuit, onNewRoom, onFullscreen, muted, onMute }: Props) {
  const { phase, paused } = view;
  const timed = phase === "question" || phase === "answering" || (phase === "reveal" && !view.reveal?.done);
  const asking = phase === "question" || phase === "answering";
  return (
    <nav className="controls">
      {phase !== "lobby" && phase !== "podium" && (
        <>
          <Button onClick={() => send({ type: "next" })}>▶ {fi.host.next} <kbd>␣</kbd></Button>
          <Button disabled={!timed} onClick={() => send({ type: paused ? "resume" : "pause" })}>
            {paused ? `▶ ${fi.host.resume}` : `❚❚ ${fi.host.pause}`}
          </Button>
          <Button disabled={!asking} onClick={() => send({ type: "extend" })}>{fi.host.extend}</Button>
          <Button disabled={!asking} onClick={() => send({ type: "skip" })}>⏭ {fi.host.skip}</Button>
        </>
      )}
      <span className="controls-gap" />
      <span className="controls-code">{fi.lobby.code} <strong>{view.code}</strong></span>
      <Button onClick={onPlayers} disabled={view.players.length === 0}>{fi.host.players} ({view.players.length})</Button>
      <Button onClick={onMute} aria-pressed={muted}>{muted ? `🔇 ${fi.host.unmute}` : `🔊 ${fi.host.mute}`}</Button>
      <Button onClick={onFullscreen}>{fi.host.fullscreen}</Button>
      {phase === "lobby" ? (
        <Button onClick={onNewRoom}>{fi.lobby.newRoom}</Button>
      ) : (
        <Button onClick={onQuit}>{fi.host.endGame}</Button>
      )}
    </nav>
  );
}

export function PlayersDialog({ kind, view, send, onClose }: {
  kind: "players" | "quit";
  view: HostView;
  send: (command: HostCommand) => void;
  onClose: () => void;
}) {
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {kind === "quit" ? (
          <>
            <h2>{fi.host.endGameConfirm}</h2>
            <Button className="primary" onClick={() => { send({ type: "toLobby" }); onClose(); }}>{fi.host.endGame}</Button>
          </>
        ) : (
          <>
            <h2>{fi.host.players}</h2>
            <ul className="kick-list">
              {view.players.map((p) => (
                <li key={p.id}>
                  <span>{p.name}{p.connected ? "" : " (⚠)"}</span>
                  <Button onClick={() => send({ type: "kick", playerId: p.id })} aria-label={fi.host.kick(p.name)}>✕</Button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Button className="quiet" onClick={onClose}>{fi.common.close}</Button>
      </div>
    </div>
  );
}
