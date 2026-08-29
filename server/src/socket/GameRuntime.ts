import {
  EVENTS,
  err,
  ok,
  type GameAction,
  type GameEventMessage,
  type PlayerId,
  type Result,
  type RoomCode,
  type RoomSnapshot,
} from '@gn/shared';
import type { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@gn/shared';
import { log } from '../logger.js';
import type { Room } from '../rooms/Room.js';
import { toPublicPlayer } from '../rooms/Room.js';
import type { RoomService } from '../rooms/RoomService.js';
import { getGameMode } from '../game/registry.js';
import type { GameModeContext } from '../game/GameMode.js';
import { hostChannel, roomChannel } from './channels.js';

type IO = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

/**
 * Mounts, drives, and unmounts game modes on top of a room.
 *
 * This is the only place that bridges the two layers. Rooms do not know modes
 * exist; modes do not know sockets exist. Everything a mode is allowed to do
 * goes through the context this class builds.
 */
export class GameRuntime {
  constructor(
    private readonly io: IO,
    private readonly rooms: RoomService,
  ) {}

  start(code: RoomCode, modeId: string): Result<RoomSnapshot> {
    const room = this.rooms.getRoom(code);
    if (!room) return err('ROOM_NOT_FOUND');

    const mode = getGameMode(modeId);
    if (!mode) return err('UNKNOWN_GAME_MODE');

    if (room.playerCount < mode.minPlayers) {
      return err(
        'NO_GAME_MODE',
        `${mode.displayName} needs at least ${mode.minPlayers} players.`,
      );
    }

    // Tear down anything already running before mounting the next mode.
    if (room.gameModeId) this.end(code);

    const ctx = this.contextFor(room);
    room.gameModeId = mode.id;
    room.gameState = mode.createState(ctx);
    room.phase = 'in-game';
    room.touch();

    this.guard(room, () => mode.onStart?.(ctx, room.gameState as never));

    log.info('game started', { code, mode: mode.id });
    this.io.to(roomChannel(code)).emit(EVENTS.ROOM_SNAPSHOT, room.toSnapshot());
    return ok(room.toSnapshot());
  }

  end(code: RoomCode): Result<RoomSnapshot> {
    const room = this.rooms.getRoom(code);
    if (!room) return err('ROOM_NOT_FOUND');
    if (!room.gameModeId) return ok(room.toSnapshot());

    const mode = getGameMode(room.gameModeId);
    if (mode) {
      const ctx = this.contextFor(room);
      this.guard(room, () => mode.onEnd?.(ctx, room.gameState as never));
    }

    log.info('game ended', { code, mode: room.gameModeId });
    room.gameModeId = null;
    room.gameState = null;
    room.phase = 'lobby';
    room.touch();

    this.io.to(roomChannel(code)).emit(EVENTS.ROOM_SNAPSHOT, room.toSnapshot());
    return ok(room.toSnapshot());
  }

  dispatch(code: RoomCode, playerId: PlayerId, action: GameAction): Result<null> {
    const room = this.rooms.getRoom(code);
    if (!room) return err('ROOM_NOT_FOUND');
    if (!room.gameModeId) return err('NO_GAME_MODE');

    const mode = getGameMode(room.gameModeId);
    if (!mode) return err('UNKNOWN_GAME_MODE');

    const ctx = this.contextFor(room);
    this.guard(room, () =>
      mode.onAction?.(ctx, room.gameState as never, playerId, action),
    );
    return ok(null);
  }

  /** Roster changes are forwarded so a running mode can adapt mid-round. */
  notifyPlayerJoined(room: Room, playerId: PlayerId): void {
    if (!room.gameModeId) return;
    const mode = getGameMode(room.gameModeId);
    const player = room.get(playerId);
    if (!mode || !player) return;
    const ctx = this.contextFor(room);
    this.guard(room, () =>
      mode.onPlayerJoin?.(ctx, room.gameState as never, toPublicPlayer(player)),
    );
  }

  notifyPlayerLeft(room: Room, playerId: PlayerId): void {
    if (!room.gameModeId) return;
    const mode = getGameMode(room.gameModeId);
    if (!mode) return;
    const ctx = this.contextFor(room);
    this.guard(room, () =>
      mode.onPlayerLeave?.(ctx, room.gameState as never, playerId),
    );
  }

  /** The capability object handed to a mode. Nothing else is reachable. */
  private contextFor(room: Room): GameModeContext {
    const io = this.io;
    return {
      snapshot: room.toSnapshot(),
      players: room.list().map(toPublicPlayer),
      broadcast: (event: GameEventMessage) => {
        io.to(roomChannel(room.code)).emit(EVENTS.GAME_EVENT, event);
      },
      sendToHost: (event: GameEventMessage) => {
        io.to(hostChannel(room.code)).emit(EVENTS.GAME_EVENT, event);
      },
      sendToPlayer: (playerId: PlayerId, event: GameEventMessage) => {
        const socketId = room.get(playerId)?.socketId;
        if (socketId) io.to(socketId).emit(EVENTS.GAME_EVENT, event);
      },
      endGame: () => {
        // Deferred so a mode can call this from inside its own hook without
        // re-entering the runtime mid-dispatch.
        setImmediate(() => this.end(room.code));
      },
    };
  }

  /**
   * A throwing game mode must never take the room down with it. We log, end
   * the game, and drop everyone back to the lobby they came from.
   */
  private guard(room: Room, fn: () => void): void {
    try {
      fn();
    } catch (error) {
      log.error('game mode threw', {
        code: room.code,
        mode: room.gameModeId,
        error: error instanceof Error ? error.message : String(error),
      });
      const failed = room.gameModeId;
      room.gameModeId = null;
      room.gameState = null;
      room.phase = 'lobby';
      room.touch();
      this.io.to(roomChannel(room.code)).emit(EVENTS.SERVER_ERROR, {
        code: 'INTERNAL',
        message: `The ${failed ?? 'game'} round crashed. Back to the lobby.`,
      });
      this.io.to(roomChannel(room.code)).emit(EVENTS.ROOM_SNAPSHOT, room.toSnapshot());
    }
  }
}
