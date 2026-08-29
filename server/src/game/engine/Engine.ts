import type { GamePlayer, PlayerId, TimerSpec } from '@gn/shared';
import type { GameActionPayload } from '@gn/shared';
import { log } from '../../logger.js';
import type {
  GameMode,
  GameTransport,
  ModeContext,
  Phase,
} from '../GameMode.js';
import { ScoreBook } from './ScoreBook.js';

/**
 * The round engine: one clock, one phase machine, one score book, shared by
 * every game mode.
 *
 * Modes never call `setTimeout`, never track "have they all answered yet", and
 * never format a countdown. They declare phases; this drives them. That is the
 * whole reason there is no parallel implementation of rounds or timers per
 * game.
 */
export class GameEngine<S> {
  private phaseId: string;
  private state!: S;
  private timer: NodeJS.Timeout | null = null;
  private timerSpec: TimerSpec | null = null;
  private readonly scores = new ScoreBook();
  private stopped = false;
  /** Guards against a phase transition triggered from inside a transition. */
  private entering = false;

  constructor(
    private readonly mode: GameMode<S>,
    private readonly transport: GameTransport,
    private readonly roomCode: string,
    /** Live roster, read on demand so late joins and drops are always current. */
    private readonly roster: () => GamePlayer[],
    private readonly config: Record<string, unknown>,
  ) {
    this.phaseId = mode.initialPhase;
  }

  get scoreBook(): ScoreBook {
    return this.scores;
  }

  get currentPhase(): string {
    return this.phaseId;
  }

  start(): void {
    const ctx = this.context();
    this.state = this.mode.createState(ctx);
    this.enter(this.mode.initialPhase);
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.clearTimer();
    this.mode.onEnd?.(this.context(), this.state);
  }

  /* ---------------------------------------------------------------- input */

  handleAction(playerId: PlayerId, action: GameActionPayload): void {
    if (this.stopped) return;
    const phase = this.phase();
    if (!phase.onAction) return;

    const ctx = this.context();
    phase.onAction(ctx, this.state, playerId, action);

    // An action can finish a phase early — that is how "everyone answered"
    // skips the rest of the clock instead of making the room wait it out.
    if (phase.isComplete?.(ctx, this.state)) {
      this.advance();
      return;
    }
    this.publish();
  }

  playerJoined(playerId: PlayerId): void {
    if (this.stopped) return;
    this.mode.onPlayerJoin?.(this.context(), this.state, playerId);
    this.publish();
  }

  playerLeft(playerId: PlayerId): void {
    if (this.stopped) return;
    const ctx = this.context();
    this.mode.onPlayerLeave?.(ctx, this.state, playerId);

    // A departure can be exactly what a phase was waiting on.
    if (this.phase().isComplete?.(ctx, this.state)) {
      this.advance();
      return;
    }
    this.publish();
  }

  /* --------------------------------------------------------- phase machine */

  private phase(): Phase<S> {
    const found = this.mode.phases.find((p) => p.id === this.phaseId);
    if (!found) throw new Error(`Unknown phase "${this.phaseId}" in ${this.mode.id}`);
    return found;
  }

  private enter(phaseId: string): void {
    if (this.stopped) return;
    this.clearTimer();
    this.phaseId = phaseId;

    const phase = this.phase();
    const ctx = this.context();

    // `goTo` from inside onEnter is legal (a phase deciding it has nothing to
    // do). The flag stops that from recursing through publish twice.
    this.entering = true;
    phase.onEnter?.(ctx, this.state);
    this.entering = false;
    if (this.stopped || this.phaseId !== phaseId) return;

    // An onEnter that already satisfied the completion rule should not sit on
    // a timer — e.g. a vote phase where everyone eligible has left.
    if (phase.isComplete?.(ctx, this.state)) {
      this.advance();
      return;
    }

    const duration =
      typeof phase.durationMs === 'function'
        ? phase.durationMs(ctx, this.state)
        : phase.durationMs;

    if (duration && duration > 0) {
      this.timerSpec = { endsAt: Date.now() + duration, durationMs: duration };
      this.timer = setTimeout(() => {
        this.timer = null;
        this.onTimeout();
      }, duration);
    } else {
      this.timerSpec = null;
    }

    this.publish();
  }

  private onTimeout(): void {
    if (this.stopped) return;
    const phase = this.phase();
    if (phase.onTimeout) {
      phase.onTimeout(this.context(), this.state);
      // A custom timeout handler may have moved us on itself.
      if (this.phaseId !== phase.id || this.stopped) return;
    }
    this.advance();
  }

  private advance(): void {
    if (this.stopped) return;
    const next = this.phase().next(this.context(), this.state);
    if (next === null) {
      this.finish();
      return;
    }
    this.enter(next);
  }

  private finish(): void {
    this.clearTimer();
    this.transport.finished();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerSpec = null;
  }

  /* -------------------------------------------------------------- publish */

  /**
   * Render both audiences and send.
   *
   * The host frame goes to the host channel; every phone gets its *own* frame,
   * built independently. That per-player render is what makes private prompts
   * safe — a phone is never sent another player's view to filter client-side.
   */
  publish(): void {
    if (this.stopped) return;
    const ctx = this.context();
    const phaseId = this.phaseId;
    const chrome = this.mode.chrome(ctx, this.state, phaseId);

    const base = {
      gameId: this.mode.id,
      gameName: this.mode.name,
      accent: this.mode.accent,
      chrome,
      phase: phaseId,
      timer: this.timerSpec,
    };

    this.transport.toHost({
      ...base,
      view: this.mode.hostView(ctx, this.state, phaseId),
    });

    for (const player of this.roster()) {
      this.transport.toPlayer(player.id, {
        ...base,
        view: this.mode.phoneView(ctx, this.state, phaseId, player.id),
      });
    }
  }

  /* -------------------------------------------------------------- context */

  private context(): ModeContext {
    const players = this.roster();
    return {
      roomCode: this.roomCode,
      players,
      connected: players.filter((p) => p.connected),
      scores: this.scores,
      config: this.config,
      player: (id) => players.find((p) => p.id === id),
      goTo: (phaseId) => {
        if (this.entering) {
          // Defer so onEnter finishes before the next phase starts.
          setImmediate(() => this.enter(phaseId));
        } else {
          this.enter(phaseId);
        }
      },
      publish: () => {
        if (!this.entering) this.publish();
      },
      end: () => {
        log.info('game ended by mode', { room: this.roomCode, mode: this.mode.id });
        this.finish();
      },
    };
  }
}
