import type {
  GameAction,
  GameEventMessage,
  PlayerId,
  PublicPlayer,
  RoomSnapshot,
} from '@gn/shared';

/**
 * The plug point for game modes.
 *
 * The room layer knows this interface and nothing else. A mode gets a context
 * with the room facts it may read and the three things it may do: broadcast,
 * whisper to one player, and end itself. It cannot reach the Socket.IO server,
 * mutate the roster, or close the room — so a buggy mode degrades into a bad
 * round, not a corrupted lobby.
 *
 * State is owned by the room (`room.gameState`) and handed back to the mode on
 * every call, which keeps modes stateless singletons and makes it possible to
 * run many rooms of the same mode in one process.
 */
export interface GameModeContext {
  /** Read-only view of the room this instance is running in. */
  readonly snapshot: RoomSnapshot;
  readonly players: PublicPlayer[];
  /** Send to the host screen and every phone in the room. */
  broadcast(event: GameEventMessage): void;
  /** Send to one phone (a private prompt, a hand of cards, a secret role). */
  sendToPlayer(playerId: PlayerId, event: GameEventMessage): void;
  /** Send only to the host screen (the shared display). */
  sendToHost(event: GameEventMessage): void;
  /** Return the room to the lobby. Safe to call from any hook. */
  endGame(): void;
}

export interface GameMode<TState = unknown> {
  /** Stable id used on the wire, e.g. "trivia". */
  readonly id: string;
  readonly displayName: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;

  /** Build the initial state for one run of this mode in one room. */
  createState(ctx: GameModeContext): TState;

  onStart?(ctx: GameModeContext, state: TState): void;
  /** A player joined or reconnected mid-game. */
  onPlayerJoin?(ctx: GameModeContext, state: TState, player: PublicPlayer): void;
  /** A player left for good (grace window expired or explicit leave). */
  onPlayerLeave?(ctx: GameModeContext, state: TState, playerId: PlayerId): void;
  /** A phone sent `game:action`. Narrow `action.type` here. */
  onAction?(
    ctx: GameModeContext,
    state: TState,
    playerId: PlayerId,
    action: GameAction,
  ): void;
  /** Teardown: clear timers, flush scores. Always called before unmount. */
  onEnd?(ctx: GameModeContext, state: TState): void;
}

/** Helper so a mode can declare itself without repeating the generic. */
export function defineGameMode<TState>(mode: GameMode<TState>): GameMode<TState> {
  return mode;
}
