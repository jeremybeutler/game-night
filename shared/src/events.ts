/**
 * The wire contract. Both the server and every client import this module, so
 * a rename here is a compile error on both sides rather than a runtime bug.
 *
 * Naming convention: `namespace:verbNoun`.
 *   host:*    commands only the host screen may send
 *   player:*  commands only a phone client may send
 *   room:*    server-authored room-layer broadcasts
 *   game:*    the pass-through channel reserved for game modes
 *
 * Request/response uses Socket.IO acknowledgements returning `Result<T>`.
 * State fan-out uses broadcasts. Nothing mutates client state except a
 * `room:snapshot` — the notification events (`room:playerJoined` and friends)
 * exist purely to drive transient UI like toasts and animations.
 */
import type {
  PlayerId,
  PlayerSession,
  PublicPlayer,
  RoomCode,
  RoomSnapshot,
  ClientRole,
} from './types.js';
import type { AppError, Result } from './errors.js';

export const EVENTS = {
  // client -> server
  HOST_CREATE_ROOM: 'host:createRoom',
  HOST_RESUME_ROOM: 'host:resumeRoom',
  HOST_CLOSE_ROOM: 'host:closeRoom',
  HOST_START_GAME: 'host:startGame',
  HOST_END_GAME: 'host:endGame',
  PLAYER_JOIN_ROOM: 'player:joinRoom',
  PLAYER_LEAVE_ROOM: 'player:leaveRoom',
  ROOM_SYNC: 'room:sync',
  GAME_ACTION: 'game:action',

  // server -> client
  ROOM_SNAPSHOT: 'room:snapshot',
  ROOM_PLAYER_JOINED: 'room:playerJoined',
  ROOM_PLAYER_LEFT: 'room:playerLeft',
  ROOM_PLAYER_CONNECTION: 'room:playerConnection',
  ROOM_CLOSED: 'room:closed',
  GAME_EVENT: 'game:event',
  SERVER_ERROR: 'server:error',
} as const;

/* ------------------------------------------------------------------ *
 * Payloads
 * ------------------------------------------------------------------ */

export interface CreateRoomPayload {
  /** Optional: pre-select a game mode at creation time. */
  gameModeId?: string;
}

export interface CreateRoomResult {
  snapshot: RoomSnapshot;
  /** Secret the host screen replays to reclaim its room after a refresh. */
  hostToken: string;
}

export interface JoinRoomPayload {
  code: RoomCode;
  name: string;
  /**
   * Present when the phone is *re*joining. If the token matches a known
   * player, that player's seat is restored instead of a new one being created.
   */
  session?: Pick<PlayerSession, 'playerId' | 'token'>;
}

export interface JoinRoomResult {
  session: PlayerSession;
  self: PublicPlayer;
  snapshot: RoomSnapshot;
  /** True when an existing seat was restored rather than a new one created. */
  reconnected: boolean;
}

/** Host screen reclaiming its room after a refresh or a dropped connection. */
export interface ResumeHostPayload {
  code: RoomCode;
  hostToken: string;
}

export type RoomClosedReason =
  | 'host-closed'
  | 'host-abandoned'
  | 'empty'
  | 'server-shutdown';

export interface RoomClosedPayload {
  code: RoomCode;
  reason: RoomClosedReason;
}

export interface PlayerJoinedPayload {
  player: PublicPlayer;
  reconnected: boolean;
}

export interface PlayerLeftPayload {
  playerId: PlayerId;
  name: string;
  reason: 'left' | 'timed-out' | 'kicked';
}

export interface PlayerConnectionPayload {
  playerId: PlayerId;
  connected: boolean;
}

export interface StartGamePayload {
  gameModeId: string;
  /**
   * Per-game overrides merged over the mode's defaults — round count, phase
   * durations, catch rule. Optional, so this stays backwards compatible with
   * the stage 1 contract.
   */
  config?: Record<string, unknown>;
}

/**
 * Game modes are opaque to this layer on purpose. A mode defines its own
 * `type` string union and payload types in its own package and narrows these
 * at its boundary; the room layer only routes them.
 */
export interface GameAction<T = unknown> {
  type: string;
  payload?: T;
}

export interface GameEventMessage<T = unknown> {
  type: string;
  payload?: T;
}

/* ------------------------------------------------------------------ *
 * Socket.IO event maps
 * ------------------------------------------------------------------ */

/** Acknowledgement callback shape used by every command. */
export type Ack<T> = (result: Result<T>) => void;

export interface ClientToServerEvents {
  'host:createRoom': (payload: CreateRoomPayload, ack: Ack<CreateRoomResult>) => void;
  'host:resumeRoom': (payload: ResumeHostPayload, ack: Ack<CreateRoomResult>) => void;
  'host:closeRoom': (ack: Ack<null>) => void;
  'host:startGame': (payload: StartGamePayload, ack: Ack<RoomSnapshot>) => void;
  'host:endGame': (ack: Ack<RoomSnapshot>) => void;
  'player:joinRoom': (payload: JoinRoomPayload, ack: Ack<JoinRoomResult>) => void;
  'player:leaveRoom': (ack: Ack<null>) => void;
  'room:sync': (ack: Ack<RoomSnapshot>) => void;
  'game:action': (action: GameAction, ack: Ack<null>) => void;
}

export interface ServerToClientEvents {
  'room:snapshot': (snapshot: RoomSnapshot) => void;
  'room:playerJoined': (payload: PlayerJoinedPayload) => void;
  'room:playerLeft': (payload: PlayerLeftPayload) => void;
  'room:playerConnection': (payload: PlayerConnectionPayload) => void;
  'room:closed': (payload: RoomClosedPayload) => void;
  'game:event': (event: GameEventMessage) => void;
  'server:error': (error: AppError) => void;
}

/** Reserved for a future multi-node deployment (Redis adapter). */
export interface InterServerEvents {
  ping: () => void;
}

/** Per-socket server-side scratch space. Never leaves the server. */
export interface SocketData {
  role: ClientRole | null;
  roomCode: RoomCode | null;
  playerId: PlayerId | null;
}

/* ------------------------------------------------------------------ *
 * Compile-time guard: every EVENTS value must exist in one of the maps.
 * If you add a constant and forget the handler signature, this fails to
 * build rather than silently sending an event nobody types.
 * ------------------------------------------------------------------ */
type KnownEventName = keyof ClientToServerEvents | keyof ServerToClientEvents;
type AssertAllEventsTyped =
  (typeof EVENTS)[keyof typeof EVENTS] extends KnownEventName ? true : never;
export const EVENTS_ARE_TYPED: AssertAllEventsTyped = true;
