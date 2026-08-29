import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import {
  EVENTS,
  err,
  ok,
  type Ack,
  type ClientToServerEvents,
  type CreateRoomResult,
  type InterServerEvents,
  type JoinRoomPayload,
  type JoinRoomResult,
  type PlayerLeftPayload,
  type Result,
  type RoomClosedReason,
  type RoomCode,
  type RoomSnapshot,
  type ServerToClientEvents,
  type SocketData,
  type GameActionPayload,
  type StartGamePayload,
} from '@gn/shared';
import { config } from '../config.js';
import { log } from '../logger.js';
import { toPublicPlayer, type Room, type ServerPlayer } from '../rooms/Room.js';
import { RoomService, type RoomListener } from '../rooms/RoomService.js';
import { GameRuntime } from './GameRuntime.js';
import { hostChannel, roomChannel } from './channels.js';

type IO = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

/**
 * Transport adapter.
 *
 * Everything here is translation: untrusted payload in, `RoomService` call,
 * `Result` out. No room rules live in this file — if you find yourself writing
 * an `if` about players or capacity here, it belongs in RoomService.
 */
export function createSocketServer(httpServer: HttpServer): {
  io: IO;
  rooms: RoomService;
} {
  const io: IO = new Server(httpServer, {
    // Same-origin by default (this process serves the client), so no CORS
    // headers at all. Only opt in when the client is genuinely hosted apart.
    ...(config.crossOrigin
      ? { cors: { origin: config.corsOrigins, methods: ['GET', 'POST'] } }
      : {}),
    // Allow the polling handshake but upgrade to WebSocket immediately after.
    // Over HTTPS that upgrade is WSS; Render's router passes it through.
    transports: ['websocket', 'polling'],
    allowUpgrades: true,
    // Phones on cellular go quiet often; be patient before declaring a drop.
    pingInterval: 20_000,
    pingTimeout: 25_000,
  });

  // Assigned immediately below; the listener only runs it after construction.
  let runtime!: GameRuntime;

  const listener: RoomListener = {
    snapshot(room: Room) {
      io.to(roomChannel(room.code)).emit(EVENTS.ROOM_SNAPSHOT, room.toSnapshot());
    },
    playerJoined(room: Room, player: ServerPlayer, reconnected: boolean) {
      io.to(roomChannel(room.code)).emit(EVENTS.ROOM_PLAYER_JOINED, {
        player: toPublicPlayer(player),
        reconnected,
      });
      runtime.notifyPlayerJoined(room, player.id);
    },
    playerLeft(room: Room, payload: PlayerLeftPayload) {
      io.to(roomChannel(room.code)).emit(EVENTS.ROOM_PLAYER_LEFT, payload);
      runtime.notifyPlayerLeft(room, payload.playerId);
    },
    playerConnection(room: Room, player: ServerPlayer) {
      io.to(roomChannel(room.code)).emit(EVENTS.ROOM_PLAYER_CONNECTION, {
        playerId: player.id,
        connected: player.connected,
      });
    },
    roomClosed(code: RoomCode, reason: RoomClosedReason) {
      io.to(roomChannel(code)).emit(EVENTS.ROOM_CLOSED, { code, reason });
      // Clients stay connected so they can show "room closed" and offer a
      // fresh join; we only detach them from the channels.
      void io.in(roomChannel(code)).socketsLeave(roomChannel(code));
      void io.in(hostChannel(code)).socketsLeave(hostChannel(code));
    },
    evictSocket(socketId: string) {
      io.sockets.sockets.get(socketId)?.disconnect(true);
    },
  };

  const rooms = new RoomService(listener);
  runtime = new GameRuntime(io, rooms);
  rooms.startSweeper();

  io.on('connection', (socket) => {
    socket.data.role = null;
    socket.data.roomCode = null;
    socket.data.playerId = null;

    // A connection stuck on long-polling still works but adds latency to every
    // broadcast. Logging the transport makes a misbehaving proxy obvious
    // instead of it presenting as "the game feels laggy". A direct WebSocket
    // connect fires no `upgrade`, hence logging both.
    log.info('socket connected', {
      id: socket.id,
      transport: socket.conn.transport.name,
    });
    socket.conn.once('upgrade', () => {
      log.info('transport upgraded', {
        id: socket.id,
        transport: socket.conn.transport.name,
      });
    });

    /** Join attempts are the only unauthenticated write, so they get a budget. */
    let joinAttempts = 0;
    let windowStartedAt = Date.now();
    const overJoinLimit = (): boolean => {
      const now = Date.now();
      if (now - windowStartedAt > config.joinWindowMs) {
        windowStartedAt = now;
        joinAttempts = 0;
      }
      joinAttempts += 1;
      return joinAttempts > config.joinAttemptsPerWindow;
    };

    /** Acks are untrusted too: a malformed client may omit the callback. */
    const reply = <T>(ack: unknown, result: Result<T>): void => {
      if (typeof ack === 'function') (ack as Ack<T>)(result);
    };

    const bindHost = (room: Room): void => {
      socket.data.role = 'host';
      socket.data.roomCode = room.code;
      void socket.join([roomChannel(room.code), hostChannel(room.code)]);
    };

    /* ------------------------- host commands ------------------------- */

    socket.on(EVENTS.HOST_CREATE_ROOM, (_payload, ack) => {
      if (socket.data.roomCode) {
        return reply(ack, err('ALREADY_JOINED'));
      }
      const room = rooms.createRoom(socket.id);
      bindHost(room);
      const result: CreateRoomResult = {
        snapshot: room.toSnapshot(),
        hostToken: room.hostToken,
      };
      reply(ack, ok(result));
    });

    socket.on(EVENTS.HOST_RESUME_ROOM, (payload, ack) => {
      if (!isObject(payload) || typeof payload.hostToken !== 'string') {
        return reply(ack, err('INVALID_SESSION'));
      }
      const resumed = rooms.resumeHost(
        String(payload.code ?? ''),
        payload.hostToken,
        socket.id,
      );
      if (!resumed.ok) return reply(ack, resumed);

      bindHost(resumed.data);
      const result: CreateRoomResult = {
        snapshot: resumed.data.toSnapshot(),
        hostToken: resumed.data.hostToken,
      };
      reply(ack, ok(result));

      // Frames are only sent when a phase changes, so a host that reconnects
      // mid-game would sit on the lobby until the next transition — refresh
      // the TV during a 60-second discussion and the room stares at a stale
      // screen. Phones already get this via `playerJoined`; the host needs it
      // asked for explicitly. After the ack, so the frame lands on a client
      // that has already stored its room.
      runtime.republish(resumed.data);
    });

    socket.on(EVENTS.HOST_CLOSE_ROOM, (ack) => {
      const binding = rooms.getBinding(socket.id);
      if (!binding || binding.role !== 'host') return reply(ack, err('NOT_HOST'));
      rooms.closeRoom(binding.code, 'host-closed');
      socket.data.roomCode = null;
      reply(ack, ok(null));
    });

    socket.on(EVENTS.HOST_START_GAME, (payload: StartGamePayload, ack) => {
      const binding = rooms.getBinding(socket.id);
      if (!binding || binding.role !== 'host') return reply(ack, err('NOT_HOST'));
      if (!isObject(payload) || typeof payload.gameModeId !== 'string') {
        return reply(ack, err('UNKNOWN_GAME_MODE'));
      }
      const config =
        isObject(payload.config) ? (payload.config as Record<string, unknown>) : {};
      reply<RoomSnapshot>(ack, runtime.start(binding.code, payload.gameModeId, config));
    });

    socket.on(EVENTS.HOST_END_GAME, (ack) => {
      const binding = rooms.getBinding(socket.id);
      if (!binding || binding.role !== 'host') return reply(ack, err('NOT_HOST'));
      reply<RoomSnapshot>(ack, runtime.end(binding.code));
    });

    /* ------------------------ player commands ------------------------ */

    socket.on(EVENTS.PLAYER_JOIN_ROOM, (payload: JoinRoomPayload, ack) => {
      if (overJoinLimit()) return reply(ack, err('RATE_LIMITED'));
      if (!isObject(payload)) return reply(ack, err('INVALID_CODE'));

      const session =
        isObject(payload.session) &&
        typeof payload.session.playerId === 'string' &&
        typeof payload.session.token === 'string'
          ? { playerId: payload.session.playerId, token: payload.session.token }
          : undefined;

      const outcome = rooms.joinRoom({
        code: String(payload.code ?? ''),
        name: String(payload.name ?? ''),
        socketId: socket.id,
        ...(session ? { session } : {}),
      });
      if (!outcome.ok) return reply(ack, outcome);

      const { room, player, reconnected } = outcome.data;
      socket.data.role = 'player';
      socket.data.roomCode = room.code;
      socket.data.playerId = player.id;
      void socket.join(roomChannel(room.code));

      const result: JoinRoomResult = {
        session: {
          playerId: player.id,
          roomCode: room.code,
          name: player.name,
          token: player.token,
        },
        self: toPublicPlayer(player),
        snapshot: room.toSnapshot(),
        reconnected,
      };
      reply(ack, ok(result));
    });

    socket.on(EVENTS.PLAYER_LEAVE_ROOM, (ack) => {
      const code = socket.data.roomCode;
      const result = rooms.leaveRoom(socket.id);
      if (code) void socket.leave(roomChannel(code));
      socket.data.role = null;
      socket.data.roomCode = null;
      socket.data.playerId = null;
      reply(ack, result);
    });

    /* -------------------------- shared ------------------------------- */

    socket.on(EVENTS.ROOM_SYNC, (ack) => {
      const binding = rooms.getBinding(socket.id);
      if (!binding) return reply(ack, err('NOT_IN_ROOM'));
      const room = rooms.getRoom(binding.code);
      if (!room) return reply(ack, err('ROOM_NOT_FOUND'));
      reply(ack, ok(room.toSnapshot()));
    });

    socket.on(EVENTS.GAME_ACTION, (action, ack) => {
      const binding = rooms.getBinding(socket.id);
      if (!binding) return reply(ack, err('NOT_IN_ROOM'));
      if (!isObject(action) || typeof action.type !== 'string') {
        return reply(ack, err('INTERNAL', 'Malformed game action.'));
      }

      // Role gate. `host.*` actions (starting a round early) come from the
      // host screen; everything else must come from a seated player. A phone
      // can never drive a host control, and the host can never cast a vote.
      const isHostAction = action.type.startsWith('host.');
      if (isHostAction && binding.role !== 'host') return reply(ack, err('NOT_HOST'));
      if (!isHostAction && binding.role !== 'player') {
        return reply(ack, err('NOT_IN_ROOM'));
      }

      reply(
        ack,
        runtime.dispatch(
          binding.code,
          binding.role === 'player' ? binding.playerId : HOST_ACTOR,
          action as unknown as GameActionPayload,
        ),
      );
    });

    socket.on('disconnect', (reason) => {
      log.info('socket disconnected', { id: socket.id, reason });
      rooms.handleDisconnect(socket.id);
    });
  });

  return { io, rooms };
}

/**
 * Stand-in player id for host-originated game actions. Never matches a real
 * player id, so a mode that ignores host actions simply sees an unknown actor.
 */
const HOST_ACTOR = '__host__';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
