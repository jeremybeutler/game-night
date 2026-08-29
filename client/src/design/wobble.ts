/**
 * Deterministic tilt.
 *
 * Seeded from a stable string — a player id, a room code letter — so an
 * element always lands at the same angle. Random-per-render would make the
 * whole board twitch on every state update, which is how this effect usually
 * goes wrong.
 */
export function wobble(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return (hash % 2000) / 1000 - 1; // -1 .. 1
}

/** A CSS rotation that scales with the global `--tilt` dial. */
export function tilt(seed: string, amount = 1): string {
  return `rotate(calc(var(--tilt) * ${(wobble(seed) * amount).toFixed(2)}))`;
}
