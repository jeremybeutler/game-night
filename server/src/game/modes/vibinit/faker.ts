import { pickOne } from '../../engine/random.js';
import type { GamePlayer } from '@gn/shared';

/**
 * Choose this round's Faker.
 *
 * Rotation rule: never the same player twice running, so nobody gets picked
 * back to back and the room can't read the pattern. "Where possible" matters —
 * with a single player left there is no alternative, so we return them rather
 * than deadlocking the round.
 */
export function pickFaker(
  players: readonly GamePlayer[],
  previousFakerId: string | null,
): string {
  if (players.length === 0) throw new Error('No players to pick a Faker from');

  const eligible = players.filter((p) => p.id !== previousFakerId);
  const pool = eligible.length > 0 ? eligible : players;
  return pickOne(pool)!.id;
}
