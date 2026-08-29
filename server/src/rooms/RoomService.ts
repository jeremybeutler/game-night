import {
  err,
  ok,
  parsePlayerName,
  parseRoomCode,
  nameKey,
  type PlayerSession,
  type Result,
  type RoomClosedReason,
  type RoomCode,
  type PlayerLeftPayload,
} from '@gn/shared';
import { config } from '../config.js';
import { log } from '../logger.js';
import { Room, toPublicPlayer, type ServerPlayer } from './Room.js';
import { generateRoomCode } from './roomCode.js';

/**
 * How the room layer talks back to the outside world.
 *
 * RoomService never imports Socket.IO. It reports what happened through this
 * interface and the socket adapter turns those calls into emits. Tests pass a
 * recording stub instead.
 */
export interface RoomListener {
  snapshot(room: Room): void;
  playerJoined(room: Room, player: ServerPlayer, reconnected: boolean): void;
  playerLeft(room: Room, payload: PlayerLeftPayload): void;
  playerConnection(room: Room, player: ServerPlayer): void;
  roomClosed(code: RoomCode, reason: RoomClosedReason): void;
  /** Ask the transport to drop a socket that has been superseded. */
  evictSocket(socketId: string): void;
}

export interface JoinRequest {
  code: string;
  name: string;
  socketId: string;
  session?: Pick<PlayerSession, 'playerId' | 'token'>;
}

export interface JoinOutcome {
  room: Room;
  player: ServerPlayer;
  reconnected: boolean;
}

export type SocketBinding =
  | { role: 'host'; code: RoomCode }
  | { role: 'player'; code: RoomCode; playerId: string };

/**
 * The authoritative store. One process, one Map, no database.
 *
 * Every mutation funnels through here, so there is exactly one place that
 * decides what a room looks like and exactly one place that announces it.
 */
export class RoomService {
  private readonly rooms = new Map<RoomCode, Room>();
  /** socketId -> what that socket is, so disconnects are O(1). */
  private readonly bindings = new Map<string, SocketBinding>();
  private sweeper: NodeJS.Timeout | null = null;

  constructor(private readonly listener: RoomListener) {}

  /* ---------------------------------------------------------------- *
   * Lookup
   * ---------------------------------------------------------------- */

  getRoom(code: RoomCode): Room | undefined {
    return this.rooms.get(code);
  }

  getBinding(socketId: string): SocketBinding | undefined {
    return this.bindings.get(socketId);
  }

  get stats() {
    return {
      rooms: this.rooms.size,
      players: [...this.rooms.values()].reduce((n, r) => n + r.playerCount, 0),
    };
  }

  /* ---------------------------------------------------------------- *
   * Host lifecycle
   * ---------------------------------------------------------------- */

  createRoom(hostSocketId: string): Room {
    const code = generateRoomCode((candidate) => this.rooms.has(candidate));
    const room = new Room(code, Date.now());
    room.hostSocketId = hostSocketId;
    this.rooms.set(code, room);
    this.bindings.set(hostSocketId, { role: 'host', code });
    log.info('room created', { code });
    return room;
  }

  /**
   * Reclaim a room after the host screen refreshed or briefly dropped.
   * Requires the host token, so a player who knows the code cannot hijack it.
   */
  resumeHost(rawCode: string, hostToken: string, socketId: string): Result<Room> {
    const parsed = parseRoomCode(rawCode);
    if (!parsed.ok) return parsed;

    const room = this.rooms.get(parsed.data);
    if (!room) return err('ROOM_NOT_FOUND');
    if (room.phase === 'closed') return err('ROOM_CLOSED');
    if (room.hostToken !== hostToken) return err('INVALID_SESSION');

    // A stale host socket may still be open (laptop sleep, tab restore).
    if (room.hostSocketId && room.hostSocketId !== socketId) {
      this.bindings.delete(room.hostSocketId);
      this.listener.evictSocket(room.hostSocketId);
    }

    this.clearHostGrace(room);
    room.hostSocketId = socketId;
    room.touch();
    this.bindings.set(socketId, { role: 'host', code: room.code });
    log.info('host resumed', { code: room.code });
    this.listener.snapshot(room);
    return ok(room);
  }

  closeRoom(code: RoomCode, reason: RoomClosedReason): void {
    const room = this.rooms.get(code);
    if (!room) return;

    room.phase = 'closed';
    room.touch();

    for (const player of room.list()) {
      room.clearGrace(player);
      if (player.socketId) this.bindings.delete(player.socketId);
    }
    this.clearHostGrace(room);
    if (room.hostSocketId) this.bindings.delete(room.hostSocketId);

    this.rooms.delete(code);
    log.info('room closed', { code, reason, players: room.playerCount });
    this.listener.roomClosed(code, reason);
  }

  /* ---------------------------------------------------------------- *
   * Join / reconnect
   * ---------------------------------------------------------------- */

  /**
   * The single entry point a phone uses, for both first joins and rejoins.
   *
   * Resolution order:
   *   1. Session token match  -> restore that exact seat (survives a rename).
   *   2. Same name, seat idle -> restore by name (the "my phone died" path).
   *   3. Same name, seat live -> NAME_TAKEN.
   *   4. Otherwise            -> new seat, subject to the 12-player cap.
   *
   * Note the deliberate trade-off in step 2: reclaiming by name alone means
   * anyone who knows the code and can see a disconnected name may take that
   * seat. That is the behaviour a party game wants (phones die, kids retype
   * their names) and the blast radius is one lobby. Step 1 is what makes the
   * common case exact.
   */
  joinRoom(request: JoinRequest): Result<JoinOutcome> {
    const parsedCode = parseRoomCode(request.code);
    if (!parsedCode.ok) return parsedCode;

    const parsedName = parsePlayerName(request.name);
    if (!parsedName.ok) return parsedName;

    const room = this.rooms.get(parsedCode.data);
    if (!room) return err('ROOM_NOT_FOUND');
    if (room.phase === 'closed') return err('ROOM_CLOSED');

    const name = parsedName.data;

    // (1) Exact session restore.
    if (request.session) {
      const existing = room.get(request.session.playerId);
      if (existing) {
        if (existing.token !== request.session.token) return err('INVALID_SESSION');

        // A rename on reconnect is fine, but not into someone else's name.
        if (existing.key !== nameKey(name) && this.isNameTaken(room, name, existing.id)) {
          return err('NAME_TAKEN');
        }
        existing.name = name;
        existing.key = nameKey(name);
        return ok(this.attach(room, existing, request.socketId, true));
      }
      // Session points at a seat we already reaped; fall through to a new one.
    }

    // (2) / (3) Name collision.
    const sameName = room.findByName(name);
    if (sameName) {
      if (sameName.connected) return err('NAME_TAKEN');
      return ok(this.attach(room, sameName, request.socketId, true));
    }

    // (4) New seat.
    if (room.isFull) return err('ROOM_FULL');

    const player = room.addPlayer(name, request.socketId, Date.now());
    this.bindings.set(request.socketId, {
      role: 'player',
      code: room.code,
      playerId: player.id,
    });
    log.info('player joined', { code: room.code, name, count: room.playerCount });

    this.listener.playerJoined(room, player, false);
    this.listener.snapshot(room);
    return ok({ room, player, reconnected: false });
  }

  /** Bind a socket to an existing seat and cancel any pending eviction. */
  private attach(
    room: Room,
    player: ServerPlayer,
    socketId: string,
    reconnected: boolean,
  ): JoinOutcome {
    // Supersede whatever socket held this seat. Dead-but-open sockets are the
    // norm on mobile: the server usually learns about the drop late.
    if (player.socketId && player.socketId !== socketId) {
      this.bindings.delete(player.socketId);
      this.listener.evictSocket(player.socketId);
    }

    room.clearGrace(player);
    player.socketId = socketId;
    player.connected = true;
    room.touch();

    this.bindings.set(socketId, {
      role: 'player',
      code: room.code,
      playerId: player.id,
    });

    log.info('player reconnected', { code: room.code, name: player.name });
    this.listener.playerJoined(room, player, reconnected);
    this.listener.snapshot(room);
    return { room, player, reconnected };
  }

  private isNameTaken(room: Room, name: string, exceptId: string): boolean {
    const key = nameKey(name);
    return room.list().some((p) => p.id !== exceptId && p.key === key);
  }

  /* ---------------------------------------------------------------- *
   * Leave / disconnect
   * ---------------------------------------------------------------- */

  /** Deliberate exit: the seat goes immediately, no grace window. */
  leaveRoom(socketId: string): Result<null> {
    const binding = this.bindings.get(socketId);
    if (!binding || binding.role !== 'player') return err('NOT_IN_ROOM');

    const room = this.rooms.get(binding.code);
    this.bindings.delete(socketId);
    if (!room) return ok(null);

    const player = room.removePlayer(binding.playerId);
    if (player) {
      this.listener.playerLeft(room, {
        playerId: player.id,
        name: player.name,
        reason: 'left',
      });
      this.listener.snapshot(room);
    }
    return ok(null);
  }

  /**
   * Transport-level drop. Nobody is removed yet: we mark them offline, show
   * that on the host screen, and start the grace window.
   */
  handleDisconnect(socketId: string): void {
    const binding = this.bindings.get(socketId);
    if (!binding) return;
    this.bindings.delete(socketId);

    const room = this.rooms.get(binding.code);
    if (!room) return;

    if (binding.role === 'host') {
      if (room.hostSocketId !== socketId) return; // already superseded
      room.hostSocketId = null;
      room.touch();
      log.warn('host disconnected', { code: room.code });
      this.listener.snapshot(room);

      this.clearHostGrace(room);
      room.hostGraceTimer = setTimeout(() => {
        room.hostGraceTimer = null;
        this.closeRoom(room.code, 'host-abandoned');
      }, config.hostGraceMs);
      return;
    }

    const player = room.get(binding.playerId);
    if (!player || player.socketId !== socketId) return; // already superseded

    player.socketId = null;
    player.connected = false;
    room.touch();
    log.info('player disconnected', { code: room.code, name: player.name });
    this.listener.playerConnection(room, player);
    this.listener.snapshot(room);

    room.clearGrace(player);
    player.graceTimer = setTimeout(() => {
      player.graceTimer = null;
      const stillSeated = room.get(player.id);
      if (!stillSeated || stillSeated.connected) return;
      room.removePlayer(player.id);
      log.info('player timed out', { code: room.code, name: player.name });
      this.listener.playerLeft(room, {
        playerId: player.id,
        name: player.name,
        reason: 'timed-out',
      });
      this.listener.snapshot(room);
    }, config.playerGraceMs);
  }

  private clearHostGrace(room: Room): void {
    if (room.hostGraceTimer) {
      clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = null;
    }
  }

  /* ---------------------------------------------------------------- *
   * Housekeeping
   * ---------------------------------------------------------------- */

  /** Backstop against rooms leaking in a process that runs for weeks. */
  startSweeper(): void {
    if (this.sweeper) return;
    this.sweeper = setInterval(() => {
      const cutoff = Date.now() - config.roomMaxAgeMs;
      for (const room of [...this.rooms.values()]) {
        if (room.createdAt < cutoff) this.closeRoom(room.code, 'server-shutdown');
      }
    }, config.sweepIntervalMs);
    this.sweeper.unref();
  }

  shutdown(): void {
    if (this.sweeper) clearInterval(this.sweeper);
    this.sweeper = null;
    for (const code of [...this.rooms.keys()]) {
      this.closeRoom(code, 'server-shutdown');
    }
  }
}

export { toPublicPlayer };
