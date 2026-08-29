import type { GamePlayer, ScoreLine } from '@gn/shared';

/**
 * Scoring for one game.
 *
 * Every mode awards through this, so "points" means the same thing everywhere
 * and the scoreboard, the round flourish (+1200), and the session total all
 * read from one place. Deltas are tracked separately so a reveal screen can
 * show what just changed without the mode keeping a parallel tally.
 */
export class ScoreBook {
  private readonly totals = new Map<string, number>();
  private readonly deltas = new Map<string, number>();

  award(playerId: string, points: number): void {
    if (points === 0) return;
    this.totals.set(playerId, (this.totals.get(playerId) ?? 0) + points);
    this.deltas.set(playerId, (this.deltas.get(playerId) ?? 0) + points);
  }

  /** Call at the start of each scoring unit (a matchup, a round, a question). */
  clearDeltas(): void {
    this.deltas.clear();
  }

  total(playerId: string): number {
    return this.totals.get(playerId) ?? 0;
  }

  delta(playerId: string): number {
    return this.deltas.get(playerId) ?? 0;
  }

  entries(): Array<[string, number]> {
    return [...this.totals.entries()];
  }

  /** Highest first, then alphabetical so ties are stable across renders. */
  standings(players: readonly GamePlayer[], withDeltas = false): ScoreLine[] {
    return [...players]
      .map((player) => ({
        playerId: player.id,
        name: player.name,
        color: player.color,
        score: this.total(player.id),
        ...(withDeltas ? { delta: this.delta(player.id) } : {}),
      }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }
}

/**
 * Points rounded the way the design rounds them.
 *
 * A 6-2 split of round 2's 1600-point pool must produce exactly +1200 and
 * +400, which are the numbers printed on the mock.
 */
export function roundPoints(value: number): number {
  return Math.round(value / 50) * 50;
}
