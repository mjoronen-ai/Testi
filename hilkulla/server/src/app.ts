/** Builds the HTTP and Socket.IO server. Tests use this too. */
import { randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import {
  ClapSchema, ConfirmSchema, GoldenSchema, HostCommandSchema, HostResumeSchema, PlayerJoinSchema, PlayerProfileSchema,
  ROOM_CODE_LENGTH, ROOM_CODE_LETTERS, SearchSchema, SubmitSchema, TopicSchema,
} from "../../shared/protocol.ts";
import type { Content } from "../core/content.ts";
import { lanAddresses, type LanAddress } from "./network.ts";
import { Bucket } from "./rate-limit.ts";
import { Room, type RoomDeps } from "./room.ts";
import { fileLog, type LogLine } from "./unrecognized-log.ts";

export const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_ROOMS = 300;

export interface AppOptions {
  content: Content;
  port: number;
  host?: string;
  publicUrl?: string | null;
  clientDir?: string | null;
  logFile?: string;
  log?: LogLine;
  /** Port written into the join address, if phones connect somewhere else (dev). */
  joinPort?: number;
  addresses?: () => LanAddress[];
}

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' ws: wss:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join("; ");

export async function createApp(options: AppOptions) {
  const fastify = Fastify({ logger: false });
  let port = options.port;

  fastify.addHook("onSend", async (_request, reply) => {
    reply.header("Content-Security-Policy", CSP);
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");
  });
  fastify.get("/healthz", async () => ({ ok: true }));

  const clientDir = options.clientDir;
  if (clientDir && existsSync(path.join(clientDir, "index.html"))) {
    await fastify.register(fastifyStatic, { root: clientDir, wildcard: false });
    const page = async (_request: unknown, reply: { sendFile(name: string): unknown }) => reply.sendFile("index.html");
    fastify.get("/liity", page);
    fastify.get("/liity/:code", page);
  }

  const deps: RoomDeps = {
    content: options.content,
    log: options.log ?? fileLog(options.logFile ?? "data/tunnistamattomat.log"),
    publicUrl: options.publicUrl || null,
    joinPort: () => options.joinPort ?? port,
    addresses: options.addresses ?? (() => lanAddresses()),
  };

  const rooms = new Map<string, Room>();
  const creation = new Map<string, Bucket>();

  const newCode = () => {
    for (;;) {
      const code = Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_LETTERS[randomInt(ROOM_CODE_LETTERS.length)]).join("");
      if (!rooms.has(code)) return code;
    }
  };

  const io = new Server(fastify.server, {
    maxHttpBufferSize: 8 * 1024,
    serveClient: false,
    // Quick detection of locked phones.
    pingInterval: 5000,
    pingTimeout: 5000,
  });

  io.on("connection", (socket: Socket) => {
    const bucket = new Bucket(40, 15);
    let room: Room | undefined;
    let playerId: string | undefined;
    let isHost = false;

    const leaveRoom = () => {
      room?.disconnect(socket, playerId);
      room = undefined;
      playerId = undefined;
      isHost = false;
    };

    type Result = { ok: true } & Record<string, unknown> | { ok: false; error: string };
    const on = <T>(event: string, schema: z.ZodType<T>, handle: (data: T) => Result) => {
      socket.on(event, (payload: unknown, ack: unknown) => {
        const reply = typeof ack === "function" ? (ack as (r: Result) => void) : () => {};
        if (!bucket.take()) return reply({ ok: false, error: "rate" });
        const parsed = schema.safeParse(payload);
        if (!parsed.success) return reply({ ok: false, error: "invalid" });
        try {
          reply(handle(parsed.data));
        } catch (error) {
          console.error(`Virhe viestissä ${event}:`, error);
          reply({ ok: false, error: "server" });
        }
      });
    };

    on("host:create", z.object({}).optional(), () => {
      const address = socket.handshake.address;
      let limit = creation.get(address);
      if (!limit) creation.set(address, (limit = new Bucket(20, 0.2)));
      if (!limit.take() || rooms.size >= MAX_ROOMS) return { ok: false, error: "rate" };
      leaveRoom();
      room = new Room(newCode(), deps);
      rooms.set(room.code, room);
      isHost = true;
      room.addHost(socket);
      return { ok: true, code: room.code, hostToken: room.hostToken };
    });

    on("host:resume", HostResumeSchema, ({ code, hostToken }) => {
      const found = rooms.get(code);
      if (!found?.isHost(hostToken)) return { ok: false, error: "not-found" };
      leaveRoom();
      room = found;
      isHost = true;
      room.addHost(socket);
      return { ok: true, code };
    });

    on("host:command", HostCommandSchema, (command) => {
      if (!room || !isHost) return { ok: false, error: "forbidden" };
      room.command(command);
      return { ok: true };
    });

    on("host:search", SearchSchema, ({ q }) => {
      if (!room || !isHost) return { ok: false, error: "forbidden" };
      return { ok: true, results: room.search(q) };
    });

    on("player:join", PlayerJoinSchema, ({ code, token, name, avatar }) => {
      const found = rooms.get(code);
      if (!found) return { ok: false, error: "not-found" };
      if (room && (room !== found || isHost)) leaveRoom();
      const result = found.join(socket, token, name, avatar);
      if (!result.ok) return result;
      room = found;
      playerId = result.playerId;
      return result;
    });

    on("player:profile", PlayerProfileSchema, ({ name, avatar }) => {
      if (!room || !playerId) return { ok: false, error: "forbidden" };
      const result = room.profile(playerId, name, avatar);
      return result === "ok" ? { ok: true } : { ok: false, error: result };
    });

    on("player:submit", SubmitSchema, ({ round, text }) => {
      if (!room || !playerId) return { ok: false, error: "forbidden" };
      const reply = room.submit(playerId, round, text);
      return reply === "rate" ? { ok: false, error: "rate" } : { ok: true, reply };
    });

    on("player:confirm", ConfirmSchema, ({ round, entityId }) => {
      if (!room || !playerId) return { ok: false, error: "forbidden" };
      const reply = room.confirm(playerId, round, entityId);
      return reply === "rate" ? { ok: false, error: "rate" } : { ok: true, reply };
    });

    on("player:topic", TopicSchema, ({ category }) => {
      if (!room || !playerId) return { ok: false, error: "forbidden" };
      return room.chooseTopic(playerId, category) ? { ok: true } : { ok: false, error: "closed" };
    });

    on("player:golden", GoldenSchema, ({ on }) => {
      if (!room || !playerId) return { ok: false, error: "forbidden" };
      return room.golden(playerId, on) ? { ok: true } : { ok: false, error: "closed" };
    });

    // No reply and no share of the other messages' allowance: a clap that is lost is lost.
    socket.on("player:clap", (payload: unknown) => {
      if (!room || !playerId) return;
      const parsed = ClapSchema.safeParse(payload);
      if (parsed.success) room.clap(playerId, parsed.data.n);
    });

    on("player:leave", z.object({}).optional(), () => {
      if (room && playerId) room.leave(playerId);
      playerId = undefined;
      room = undefined;
      return { ok: true };
    });

    socket.on("disconnect", leaveRoom);
  });

  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.emptySince !== null && now - room.emptySince > ROOM_TTL_MS) {
        room.close();
        rooms.delete(code);
      }
    }
    if (creation.size > 1000) creation.clear();
  }, 60_000);
  sweeper.unref();

  await fastify.listen({ port: options.port, host: options.host ?? "0.0.0.0" });
  const bound = fastify.server.address();
  if (bound && typeof bound === "object") port = bound.port;

  return {
    port,
    rooms,
    async close() {
      clearInterval(sweeper);
      for (const room of rooms.values()) room.close();
      await io.close();
      await fastify.close();
    },
  };
}
