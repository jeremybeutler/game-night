import type {
  GameFrame,
  GameActionPayload,
  GamePlayer,
  HostView,
  PhoneView,
  PlayerId,
} from '@gn/shared';
import type { ScoreBook } from './engine/ScoreBook.js';

/**
 * The plug point for game modes.
 *
 * A mode is a *description*, not a driver: it declares its phases, how long
 * each lasts, what advances it, and how to render the two audiences. The
 * engine owns the clock, the ordering, the score book, and the transport — so
 * rounds, timers, and scoring have exactly one implementation across all three
 * games.
 *
 * State is owned by the engine and handed back on every call, which keeps
 * modes stateless singletons and lets one process run many rooms at once.
 */

/** What a mode may read and do. Deliberately small. */
export interface ModeContext {
  readonly roomCode: string;
  /** Everyone seated, including players currently reconnecting. */
  readonly players: GamePlayer[];
  /** Only those with a live socket — who can actually be waited on. */
  readonly connected: GamePlayer[];
  readonly scores: ScoreBook;
  /** Config overrides, merged over the mode's defaults. */
  readonly config: Record<string, unknown>;

  player(id: PlayerId): GamePlayer | undefined;
  /** Jump to a named phase now, cancelling the current timer. */
  goTo(phaseId: string): void;
  /** Re-send both audiences' views without changing phase. */
  publish(): void;
  /** Finish the game and hand the room back to the lobby. */
  end(): void;
}

export interface Phase<S> {
  id: string;
  /**
   * Milliseconds, or a function of state for phases whose length depends on
   * the round. Omit for phases that only end when `isComplete` says so.
   */
  durationMs?: number | ((ctx: ModeContext, state: S) => number);
  onEnter?(ctx: ModeContext, state: S): void;
  onAction?(
    ctx: ModeContext,
    state: S,
    playerId: PlayerId,
    action: GameActionPayload,
  ): void;
  /** Defaults to advancing via `next`. Override to do work first. */
  onTimeout?(ctx: ModeContext, state: S): void;
  /**
   * Checked after every action: lets a phase end the instant everyone has
   * answered instead of burning the rest of the clock.
   */
  isComplete?(ctx: ModeContext, state: S): boolean;
  /** Next phase id, or null to end the game. */
  next(ctx: ModeContext, state: S): string | null;
}

export interface GameMode<S = unknown> {
  readonly id: string;
  readonly name: string;
  readonly accent: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;

  createState(ctx: ModeContext): S;
  readonly initialPhase: string;
  readonly phases: ReadonlyArray<Phase<S>>;

  /** The Space Mono line in the header, e.g. "ROUND 2 OF 3". */
  chrome(ctx: ModeContext, state: S, phaseId: string): string;
  hostView(ctx: ModeContext, state: S, phaseId: string): HostView;
  phoneView(
    ctx: ModeContext,
    state: S,
    phaseId: string,
    playerId: PlayerId,
  ): PhoneView;

  onPlayerJoin?(ctx: ModeContext, state: S, playerId: PlayerId): void;
  onPlayerLeave?(ctx: ModeContext, state: S, playerId: PlayerId): void;
  onEnd?(ctx: ModeContext, state: S): void;
}

/** How the engine reaches the outside world. No Socket.IO in the game layer. */
export interface GameTransport {
  toHost(frame: GameFrame<HostView>): void;
  toPlayer(playerId: PlayerId, frame: GameFrame<PhoneView>): void;
  /** Ask the runtime to unmount this game and return the room to the lobby. */
  finished(): void;
}

/** Helper so a mode can declare itself without restating the generic. */
export function defineGameMode<S>(mode: GameMode<S>): GameMode<S> {
  return mode;
}
