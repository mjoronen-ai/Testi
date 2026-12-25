/** Hearing the phones clap in the stand. */
import { useEffect, useRef, type RefObject } from "react";
import type { Socket } from "socket.io-client";
import type { Claps } from "../../../shared/protocol.ts";
import { clapBeat } from "../../../shared/reveal.ts";
import { sounds } from "../audio/sound.ts";

/** Claps older than this no longer keep the crowd going. */
const CLAP_MEMORY_MS = 800;

/**
 * The crowd: phones clap, the stand bounces and the host claps along on a beat that speeds
 * up before the best jump. `untilBest` says how far away that jump is.
 */
export function useCrowd(socket: Socket, stand: RefObject<HTMLDivElement | null>, untilBest: () => number | null, hushed: boolean) {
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
