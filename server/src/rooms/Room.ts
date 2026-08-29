import { randomBytes, randomUUID } from 'node:crypto';
import {
  MAX_PLAYERS_PER_ROOM,
  colorForPlayerId,
  nameKey,
  type PlayerId,
  type PublicPlayer,
  type RoomCode,
  type RoomPhase,
  type RoomSnapshot,
  type SessionStanding,
  type SessionSummary,
} from '@gn/shared';

/**
 * Cross-game running totals for one room. Plain data: the room deliberately
 * knows nothing about how points were earned.
 */
export interface SessionTally {
  /**
   * playerId -> their session record. Name and colour are stored alongside the
   * points so somebody who leaves after game two still appears on the final
   * board rather than silently vanishing from it.
   */
  byPlayer: Map<
    string,
    { name: string; color: string; perGame: Map<string, number> }
  >;
  /** Game ids in the order they were played. */
  gamesPlayed: string[];
}

/**
 * Server-side player record. Extends the public shape with the things clients
 * must never see: the reconnect token, the current socket, and the pending
 * eviction timer.
 */
export interface ServerPlayer extends PublicPlayer {
  token: string;
  /** Casefolded name, used for duplicate detection. */
  key: string;
  socketId: string | null;
  /** Set while the player is inside the disconnect grace window. */
  graceTimer: NodeJS.Timeout | null;
}

/**
 * A single room. Pure in-memory state plus the small amount of logic that has
 * to stay consistent (ordering, versioning, snapshotting).
 *
 * Deliberately knows nothing about sockets, Express, or game modes — it is
 * driven entirely by RoomService. That makes it unit-testable with no I/O and
 * means a future move to Redis touches the service, not this class.
 */
export class Room {
  readonly code: RoomCode;
  readonly createdAt: number;
  readonly maxPlayers = MAX_PLAYERS_PER_ROOM;

  /** Secret that lets a refreshed host screen reclaim this room. */
  readonly hostToken: string;

  phase: RoomPhase = 'lobby';
  hostSocketId: string | null = null;
  hostGraceTimer: NodeJS.Timeout | null = null;
  version = 0;

  /** Insertion-ordered, so the host list never reshuffles. */
  private readonly players = new Map<PlayerId, ServerPlayer>();

  /** Mounted game mode, owned by the game layer. Opaque here. */
  gameModeId: string | null = null;
  /** The running GameEngine, stored opaquely so rooms stay game-agnostic. */
  gameEngine: unknown = null;

  /**
   * Points carried across games in one sitting, so a group can play all three
   * and get a combined result. Lives on the room because it must outlive any
   * single game and die with the room.
   */
  readonly session: SessionTally = { byPlayer: new Map(), gamesPlayed: [] };

  constructor(code: RoomCode, now: number) {
    this.code = code;
    this.createdAt = now;
    this.hostToken = randomBytes(24).toString('base64url');
  }

  get hostConnected(): boolean {
    return this.hostSocketId !== null;
  }

  get playerCount(): number {
    return this.players.size;
  }

  get isFull(): boolean {
    return this.players.size >= this.maxPlayers;
  }

  list(): ServerPlayer[] {
    return [...this.players.values()];
  }

  get(playerId: PlayerId): ServerPlayer | undefined {
    return this.players.get(playerId);
  }

  findByName(name: string): ServerPlayer | undefined {
    const key = nameKey(name);
    return this.list().find((p) => p.key === key);
  }

  findBySocket(socketId: string): ServerPlayer | undefined {
    return this.list().find((p) => p.socketId === socketId);
  }

  addPlayer(name: string, socketId: string, now: number): ServerPlayer {
    const id = randomUUID();
    const player: ServerPlayer = {
      id,
      name,
      key: nameKey(name),
      color: colorForPlayerId(id),
      connected: true,
      joinedAt: now,
      token: randomBytes(24).toString('base64url'),
      socketId,
      graceTimer: null,
    };
    this.players.set(id, player);
    this.touch();
    return player;
  }

  removePlayer(playerId: PlayerId): ServerPlayer | undefined {
    const player = this.players.get(playerId);
    if (!player) return undefined;
    this.clearGrace(player);
    this.players.delete(playerId);
    this.touch();
    return player;
  }

  clearGrace(player: ServerPlayer): void {
    if (player.graceTimer) {
      clearTimeout(player.graceTimer);
      player.graceTimer = null;
    }
  }

  /** Bump the version so clients can discard out-of-order snapshots. */
  touch(): void {
    this.version += 1;
  }

  toSnapshot(): RoomSnapshot {
    return {
      code: this.code,
      phase: this.phase,
      players: this.list().map(toPublicPlayer),
      maxPlayers: this.maxPlayers,
      hostConnected: this.hostConnected,
      gameModeId: this.gameModeId,
      createdAt: this.createdAt,
      version: this.version,
      session: this.sessionSummary(),
    };
  }

  /** Cross-game standings, highest first, ties broken alphabetically. */
  private sessionSummary(): SessionSummary {
    const standings: SessionStanding[] = [...this.session.byPlayer.entries()].map(
      ([playerId, record]) => {
        // Prefer the live roster's name: a player may have renamed on rejoin.
        const seated = this.get(playerId);
        const perGame = Object.fromEntries(record.perGame);
        return {
          playerId,
          name: seated?.name ?? record.name,
          color: seated?.color ?? record.color,
          total: Object.values(perGame).reduce((sum, n) => sum + n, 0),
          perGame,
        };
      },
    );

    standings.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    return { gamesPlayed: [...this.session.gamesPlayed], standings };
  }
}

/** Strip the server-only fields. The single place that boundary is enforced. */
export function toPublicPlayer(player: ServerPlayer): PublicPlayer {
  return {
    id: player.id,
    name: player.name,
    color: player.color,
    connected: player.connected,
    joinedAt: player.joinedAt,
  };
}
