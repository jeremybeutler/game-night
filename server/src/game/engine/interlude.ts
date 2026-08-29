import type { ModeContext, Phase } from '../GameMode.js';

/** How long the room gets to breathe between rounds, unless overridden. */
export const DEFAULT_INTERLUDE_MS = 4_000;

/**
 * The pause between rounds, shared by every game.
 *
 * Without it a round ends and the next one's first screen appears in the same
 * frame — answers are in, and the room is already being asked for the next
 * thing before anyone has looked up. This phase does nothing except hold, so
 * the result stays readable and the next round has a visible start.
 *
 * It is a phase like any other, which means the engine's clock, the frame
 * envelope and the countdown treatment all apply for free — the only reason
 * this factory exists is so the three games can't drift apart on the pacing.
 */
export function interludePhase<S>(spec: {
  id: string;
  next: (ctx: ModeContext, state: S) => string | null;
  /** Config key holding an override, e.g. `interludeMs`. */
  durationMs?: (ctx: ModeContext, state: S) => number;
}): Phase<S> {
  return {
    id: spec.id,
    durationMs: (ctx, state) =>
      spec.durationMs?.(ctx, state) ?? interludeMs(ctx),
    next: spec.next,
  };
}

/** Reads `interludeMs` from per-game config, falling back to the default. */
export function interludeMs(ctx: ModeContext): number {
  const raw = ctx.config.interludeMs;
  return typeof raw === 'number' && raw > 0 ? raw : DEFAULT_INTERLUDE_MS;
}
