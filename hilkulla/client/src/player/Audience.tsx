/** During the reveal the phone is a seat in the stand: clap, and see your own result arrive. */
import { useEffect, useMemo, useRef } from "react";
import type { Socket } from "socket.io-client";
import { fi } from "../../../shared/i18n/fi.ts";
import type { PlayerView } from "../../../shared/protocol.ts";
import { CLAP_SEND_MS } from "../../../shared/protocol.ts";
import { CLAP_BUILD_MS, clapBeat } from "../../../shared/reveal.ts";

/** Taps are counted here and sent in bundles, at most four a second. */
export function ClapButton({ socket, buildInMs, small }: { socket: Socket; buildInMs: number | null; small: boolean }) {
  const taps = useRef(0);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (taps.current === 0) return;
      // Volatile: claps that could not be sent are not worth sending later.
      socket.volatile.emit("player:clap", { n: Math.min(20, taps.current) });
      taps.current = 0;
    }, CLAP_SEND_MS);
    return () => window.clearInterval(id);
  }, [socket]);

  // The button throbs on the crowd's beat, which gathers pace before the best jump.
  const bestAt = useMemo(
    () => (buildInMs === null ? null : performance.now() + buildInMs + CLAP_BUILD_MS),
    [buildInMs],
  );
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let id = 0;
    const beat = () => {
      if (!still.matches) {
        button.current?.animate([{ scale: "1" }, { scale: "1.05" }, { scale: "1" }], { duration: 170, easing: "ease-out" });
      }
      id = window.setTimeout(beat, clapBeat(bestAt === null ? null : bestAt - performance.now()));
    };
    beat();
    return () => window.clearTimeout(id);
  }, [bestAt]);

  const clap = () => {
    taps.current++;
    navigator.vibrate?.(8);
  };
  return (
    <button
      ref={button} type="button" className={small ? "clap small-clap" : "clap"}
      onPointerDown={clap}
      // A keyboard press has no pointer; it arrives as a click without a count.
      onClick={(e) => { if (e.detail === 0) clap(); }}
    >
      {fi.player.clap}
    </button>
  );
}

export function Audience({ view, socket, children }: { view: PlayerView; socket: Socket; children: React.ReactNode }) {
  const seen = view.result !== null;
  return (
    <>
      {children ?? <p className="watch">{fi.player.watchScreen}</p>}
      {view.phase === "reveal" && (
        <>
          <ClapButton socket={socket} buildInMs={view.crowd?.buildInMs ?? null} small={seen} />
          {!seen && <p className="hint clap-hint">{fi.player.clapHint}</p>}
        </>
      )}
    </>
  );
}
