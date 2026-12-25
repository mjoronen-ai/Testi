import { useEffect, useReducer, useState } from "react";
import { io, type Socket } from "socket.io-client";

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** One socket per page. */
export function useSocket(): { socket: Socket; online: boolean } {
  const [socket] = useState(() => io({ autoConnect: false, transports: ["websocket", "polling"], reconnectionDelayMax: 2000 }));
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    socket.on("connect", up);
    socket.on("disconnect", down);
    socket.connect();
    return () => {
      socket.off("connect", up);
      socket.off("disconnect", down);
      socket.disconnect();
    };
  }, [socket]);
  return { socket, online };
}

export async function request<T = object>(socket: Socket, event: string, payload: unknown = {}): Promise<Ack<T>> {
  try {
    return (await socket.timeout(8000).emitWithAck(event, payload)) as Ack<T>;
  } catch {
    return { ok: false, error: "server" };
  }
}

/** localStorage may be unavailable (private mode); the game must work anyway. */
export const storage = {
  get<T>(key: string): T | null {
    try {
      const raw = window.localStorage.getItem(`hilkulla:${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown) {
    try {
      window.localStorage.setItem(`hilkulla:${key}`, JSON.stringify(value));
    } catch {
      // not remembered, that is all
    }
  },
};

/** crypto.randomUUID is missing on plain http, getRandomValues is not. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const random = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/**
 * Milliseconds left, counted down locally from what the server said. The phone's wall clock
 * is never used.
 */
export function useRemaining(view: { remainingMs: number | null; paused: boolean } | null): number | null {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const [anchor, setAnchor] = useState<{ view: object | null; end: number | null }>({ view: null, end: null });
  if (anchor.view !== view) {
    setAnchor({ view, end: view?.remainingMs == null ? null : performance.now() + view.remainingMs });
  }
  const running = anchor.end !== null && !view?.paused;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [running, anchor]);
  if (!view || view.remainingMs === null || anchor.end === null) return null;
  return view.paused ? view.remainingMs : Math.max(0, anchor.end - performance.now());
}
