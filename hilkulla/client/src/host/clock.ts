import { useEffect, useMemo, useReducer, useRef } from "react";

/**
 * Milliseconds into a show that the server times: its figure when the view arrived, then
 * counted locally. `view` is whatever object carried the figure.
 */
export function useShowClock(elapsedMs: number, running: boolean, view: object): number {
  const [, frame] = useReducer((n: number) => n + 1, 0);
  const anchor = useMemo(() => ({ at: performance.now() }), [view]);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(frame, 40);
    return () => window.clearInterval(id);
  }, [running]);
  return elapsedMs + (running ? performance.now() - anchor.at : 0);
}

/** Plays `sound` once when `key` first becomes non-null. */
export function useCue(key: string | null, sound: () => void, delayMs = 0) {
  const played = useRef(new Set<string>());
  useEffect(() => {
    if (key === null || played.current.has(key)) return;
    played.current.add(key);
    const id = window.setTimeout(sound, delayMs);
    return () => window.clearTimeout(id);
  }, [key]);
}
