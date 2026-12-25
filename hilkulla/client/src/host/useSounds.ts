/** Sounds that follow from what changes on the screen. The reveal plays its own. */
import { useEffect, useRef } from "react";
import type { HostView } from "../../../shared/protocol.ts";
import { sounds, unlockAudio } from "../audio/sound.ts";

export function useGameSounds(view: HostView | null, remainingMs: number | null) {
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const previous = useRef<HostView | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = view;
    if (!view || !before) return;
    if (view.phase !== before.phase) {
      if (view.phase === "answering") sounds.whistle();
      if (view.phase === "reveal" && view.players.some((p) => p.connected)) sounds.timeUp();
      if (view.phase === "podium") sounds.fanfare();
      return;
    }
    const done = (v: HostView) => v.players.filter((p) => p.status === "done").length;
    if (view.phase === "answering" && done(view) > done(before)) sounds.answered();
    if (view.phase === "lobby" && view.players.length > before.players.length) sounds.join();
  }, [view]);

  const second = remainingMs === null ? null : Math.ceil(remainingMs / 1000);
  useEffect(() => {
    if (view?.phase === "answering" && second !== null && second > 0 && second <= 5 && !view.paused) sounds.tick();
  }, [second, view?.phase]);
}
