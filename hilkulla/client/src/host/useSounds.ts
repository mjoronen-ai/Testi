/** Sounds that follow from what changes on the screen. The reveal plays its own. */
import { useEffect, useRef } from "react";
import type { HostView } from "../../../shared/protocol.ts";
import { playMusic } from "../audio/music.ts";
import { sounds, unlockAudio } from "../audio/sound.ts";

/** Loppukiri: the last seconds of the answering time. */
export const URGENT_MS = 10_000;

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
      if (view.phase === "topic" && view.topic!.category !== null) sounds.rise();
      if (view.phase === "question" && view.raise) sounds.rise();
      return;
    }
    if (view.topic && before.topic) {
      if (view.topic.category !== null && before.topic.category === null) sounds.rise();
      if (view.topic.golden > before.topic.golden) sounds.golden();
    }
    const done = (v: HostView) => v.players.filter((p) => p.status === "done").length;
    if (view.phase === "answering" && done(view) > done(before)) sounds.answered();
    if (view.phase === "lobby" && view.players.length > before.players.length) sounds.join();
  }, [view]);

  const left = useRef(remainingMs);
  left.current = remainingMs;
  const urgent = view?.phase === "answering" && !view.paused && remainingMs !== null && remainingMs > 0 && remainingMs <= URGENT_MS;
  useEffect(() => {
    if (!urgent) return;
    let id = 0;
    // From one beat a second down to more than two.
    const beat = () => {
      sounds.heartbeat();
      id = window.setTimeout(beat, 420 + (left.current ?? 0) * 0.056);
    };
    beat();
    return () => window.clearTimeout(id);
  }, [urgent]);

  // The music makes way for the heartbeat at the end.
  const music = !!view && ["lobby", "topic", "question", "answering"].includes(view.phase) && !view.paused && !urgent;
  useEffect(() => playMusic(music), [music]);
}
