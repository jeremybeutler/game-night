import {
  EVENTS,
  err,
  ok,
  type GameActionPayload,
  type GameFrame,
  type GamePlayer,
  type HostView,
  type PhoneView,
  type PlayerId,
  type Result,
  type RoomCode,
  type RoomSnapshot,
  type ClientToServerEvents,
  type InterServerEvents,
  type ServerToClientEvents,
  type SocketData,
} from '@gn/shared';
import type { Server } from 'socket.io';
import { log } from '../logger.js';
import type { Room } from '../rooms/Room.js';
import { toPublicPlayer } from '../rooms/Room.js';
import type { RoomService } from '../rooms/RoomService.js';
import { getGameMode } from '../game/registry.js';
import { GameEngine } from '../game/engine/Engine.js';
import type { GameTransport } from '../game/GameMode.js';
import { hostChannel, roomChannel } from './channels.js';

type IO = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

/**
 * Bridges the room layer and the game engine.
 *
 * This is the only place the two meet. Rooms do not know games exist; the
 * engine does not know Socket.IO exists. Everything a game can emit passes
 * through the transport built here.
 */
export class GameRuntime {
  constructor(
    private readonly io: IO,
    private readonly rooms: RoomService,
  ) {}

  private engineFor(room: Room): GameEngine<unknown> | null {
    return (room.gameEngine as GameEngine<unknown> | null) ?? null;
  }

  start(
    code: RoomCode,
    modeId: string,
    config: Record<string, unknown> = {},
  ): Result<RoomSnapshot> {
    const room = this.rooms.getRoom(code);
    if (!room) return err('ROOM_NOT_FOUND');

    const mode = getGameMode(modeId);
    if (!mode) return err('UNKNOWN_GAME_MODE');

    const seated = room.list().length;
    if (seated < mode.minPlayers) {
      return err(
        'NO_GAME_MODE',
        `${mode.name} needs at least ${mode.minPlayers} players.`,
      );
    }

    // Tear down anything already running before mounting the next game.
    if (room.gameModeId) this.end(code);

    const transport: GameTransport = {
      toHost: (frame: GameFrame<HostView>) => {
        this.io.to(hostChannel(code)).emit(EVENTS.GAME_EVENT, {
          type: 'host:frame',
          payload: frame,
        });
      },
      toPlayer: (playerId: PlayerId, frame: GameFrame<PhoneView>) => {
        const socketId = room.get(playerId)?.socketId;
        if (socketId) {
          this.io.to(socketId).emit(EVENTS.GAME_EVENT, {
            type: 'phone:frame',
            payload: frame,
          });
        }
      },
      // Deferred: a mode may finish from inside its own hook, and unmounting
      // mid-dispatch would pull the state out from under the engine.
      finished: () => setImmediate(() => this.end(code)),
    };

    const engine = new GameEngine(
      mode,
      transport,
      code,
      () => rosterFor(room),
      config,
    );

    room.gameModeId = mode.id;
    room.gameEngine = engine;
    room.phase = 'in-game';
    room.touch();

    log.info('game started', { code, mode: mode.id, players: seated });
    this.io.to(roomChannel(code)).emit(EVENTS.ROOM_SNAPSHOT, room.toSnapshot());

    this.guard(room, () => engine.start());
    return ok(room.toSnapshot());
  }

  end(code: RoomCode): Result<RoomSnapshot> {
    const room = this.rooms.getRoom(code);
    if (!room) return err('ROOM_NOT_FOUND');
    if (!room.gameModeId) return ok(room.toSnapshot());

    const engine = this.engineFor(room);
    const finishedId = room.gameModeId;

    if (engine) {
      this.guard(room, () => engine.stop());
      // Fold this game's points into the session running total, so a group can
      // play all three and still get one combined result.
      // Everyone seated gets a line for this game, including a zero. Folding
      // only the score book would drop anyone who scored nothing, so they
      // would vanish from the session board rather than sitting at the bottom
      // of it — which is where they belong.
      const tally = room.session.byPlayer;
      const scored = new Map(engine.scoreBook.entries());
      for (const player of room.list()) {
        const record = tally.get(player.id) ?? {
          name: player.name,
          color: player.color,
          perGame: new Map<string, number>(),
        };
        record.name = player.name;
        record.color = player.color;
        record.perGame.set(finishedId, scored.get(player.id) ?? 0);
        tally.set(player.id, record);
      }

      // Someone who scored but has since left still keeps their points.
      for (const [playerId, points] of scored) {
        if (tally.has(playerId)) continue;
        tally.set(playerId, {
          name: 'Someone',
          color: '#8A97AB',
          perGame: new Map([[finishedId, points]]),
        });
      }
      if (!room.session.gamesPlayed.includes(finishedId)) {
        room.session.gamesPlayed.push(finishedId);
      }
    }

    log.info('game ended', { code, mode: finishedId });
    room.gameModeId = null;
    room.gameEngine = null;
    room.phase = 'lobby';
    room.touch();

    this.io.to(roomChannel(code)).emit(EVENTS.ROOM_SNAPSHOT, room.toSnapshot());
    return ok(room.toSnapshot());
  }

  dispatch(code: RoomCode, playerId: PlayerId, action: GameActionPayload): Result<null> {
    const room = this.rooms.getRoom(code);
    if (!room) return err('ROOM_NOT_FOUND');
    const engine = this.engineFor(room);
    if (!engine) return err('NO_GAME_MODE');

    this.guard(room, () => engine.handleAction(playerId, action));
    return ok(null);
  }

  /** Roster changes are forwarded so a running game can adapt mid-round. */
  notifyPlayerJoined(room: Room, playerId: PlayerId): void {
    const engine = this.engineFor(room);
    if (!engine) return;
    this.guard(room, () => engine.playerJoined(playerId));
  }

  notifyPlayerLeft(room: Room, playerId: PlayerId): void {
    const engine = this.engineFor(room);
    if (!engine) return;
    this.guard(room, () => engine.playerLeft(playerId));
  }

  /** A reconnecting phone needs its private view resent immediately. */
  republish(room: Room): void {
    const engine = this.engineFor(room);
    if (!engine) return;
    this.guard(room, () => engine.publish());
  }

  /**
   * A throwing game must never take the room down with it. We log, unmount,
   * and drop everyone back to the lobby they came from.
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
      room.gameEngine = null;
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

/** The roster as games see it: identity plus the running score. */
function rosterFor(room: Room): GamePlayer[] {
  return room.list().map((player) => {
    const pub = toPublicPlayer(player);
    return {
      id: pub.id,
      name: pub.name,
      color: pub.color,
      connected: pub.connected,
      score: 0,
    };
  });
}
