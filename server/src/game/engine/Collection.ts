import type { GamePlayer, PlayerId, WaitingOn } from '@gn/shared';

/**
 * A reusable pre-game collection phase.
 *
 * Friend Trivia needs it first — players are the content, so the game cannot
 * start until they have written some — but nothing here is trivia-specific.
 * Any future mode that needs players to contribute material before play
 * (drawings, confessions, captions) gets the submission tracking, the typing
 * indicator, and the "can we start yet?" rule for free.
 *
 * The one interesting rule: `canStart` is satisfied when *everyone* has
 * submitted at least one item, not when everyone has finished. Waiting for the
 * last person to finish their second question is how a party stalls.
 */
export class Collection<T> {
  private readonly items = new Map<PlayerId, T[]>();
  private readonly typingAt = new Map<PlayerId, number>();

  constructor(
    /** How many items each player is asked for. */
    readonly required: number,
    /** How long after a keystroke a player still counts as "typing". */
    private readonly typingWindowMs = 4_000,
  ) {}

  submit(playerId: PlayerId, item: T): boolean {
    const existing = this.items.get(playerId) ?? [];
    if (existing.length >= this.required) return false;
    existing.push(item);
    this.items.set(playerId, existing);
    this.typingAt.delete(playerId);
    return true;
  }

  markTyping(playerId: PlayerId): void {
    this.typingAt.set(playerId, Date.now());
  }

  isTyping(playerId: PlayerId): boolean {
    const at = this.typingAt.get(playerId);
    return at !== undefined && Date.now() - at < this.typingWindowMs;
  }

  countFor(playerId: PlayerId): number {
    return this.items.get(playerId)?.length ?? 0;
  }

  /** Everything submitted, flattened, in submission order. */
  all(): Array<{ playerId: PlayerId; item: T }> {
    return [...this.items.entries()].flatMap(([playerId, list]) =>
      list.map((item) => ({ playerId, item })),
    );
  }

  /** True once every connected player has contributed at least one item. */
  canStart(players: readonly GamePlayer[]): boolean {
    const eligible = players.filter((p) => p.connected);
    return eligible.length > 0 && eligible.every((p) => this.countFor(p.id) >= 1);
  }

  /** True once everyone has submitted their full quota. */
  isComplete(players: readonly GamePlayer[]): boolean {
    const eligible = players.filter((p) => p.connected);
    return (
      eligible.length > 0 &&
      eligible.every((p) => this.countFor(p.id) >= this.required)
    );
  }

  /** Progress, counted in items rather than people. */
  progress(players: readonly GamePlayer[]): WaitingOn {
    const eligible = players.filter((p) => p.connected);
    const done = eligible.filter((p) => this.countFor(p.id) >= this.required);
    return {
      done: done.length,
      total: eligible.length,
      names: eligible
        .filter((p) => this.countFor(p.id) < this.required)
        .map((p) => p.name),
    };
  }
}
