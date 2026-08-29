/**
 * Domain types shared by the server and both clients.
 *
 * Everything here describes the *room* layer only. Game-mode specific state is
 * deliberately opaque (`unknown`) at this level so that adding a game mode
 * never requires editing this file.
 */

/** Room codes are always 4 uppercase letters, e.g. "PLUM". */
export type RoomCode = string;

/** Server-generated, stable for the lifetime of a player's participation. */
export type PlayerId = string;

/** Which screen a socket is acting as. */
export type ClientRole = 'host' | 'player';

/**
 * Room lifecycle phases. The room layer only ever moves between `lobby` and
 * `closed`; `in-game` is set by whichever game mode is running on top of it.
 */
export type RoomPhase = 'lobby' | 'in-game' | 'closed';

/** A player as seen by every client in the room. No secrets in here. */
export interface PublicPlayer {
  id: PlayerId;
  /** Display name exactly as the player typed it. */
  name: string;
  /** Deterministic accent colour derived from the id, for avatars/chips. */
  color: string;
  /** False while the socket is dropped but inside the reconnect grace window. */
  connected: boolean;
  /** Epoch ms. Stable across reconnects — used for join-order display. */
  joinedAt: number;
}

/**
 * The authoritative room state, broadcast to everyone on every change.
 *
 * Full-snapshot fan-out (rather than deltas) keeps clients trivially correct:
 * a late or reconnecting client needs no replay, it just takes the latest
 * snapshot. Rooms cap at 12 players, so the payload stays tiny.
 */
export interface RoomSnapshot {
  code: RoomCode;
  phase: RoomPhase;
  players: PublicPlayer[];
  maxPlayers: number;
  hostConnected: boolean;
  /** Id of the mounted game mode, or null while sitting in the lobby. */
  gameModeId: string | null;
  createdAt: number;
  /** Bumped on every mutation. Clients drop out-of-order snapshots. */
  version: number;
  /** Running totals across the games played so far in this room. */
  session: SessionSummary;
}

/** One player's running total across every game played this sitting. */
export interface SessionStanding {
  playerId: PlayerId;
  name: string;
  color: string;
  total: number;
  /** gameId -> points scored in that game. */
  perGame: Record<string, number>;
}

/**
 * Cross-game scoring for one room.
 *
 * Lives on the room snapshot rather than inside a game frame, because it has
 * to outlive any single game — it is what lets a group play all three and get
 * one combined result.
 */
export interface SessionSummary {
  /** Game ids in the order they were played. */
  gamesPlayed: string[];
  standings: SessionStanding[];
}

/** Identity handed back to a player so it can prove who it is on reconnect. */
export interface PlayerSession {
  playerId: PlayerId;
  roomCode: RoomCode;
  name: string;
  /** Opaque bearer token, checked on rejoin. Never shown to other players. */
  token: string;
}
