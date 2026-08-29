import { fileURLToPath } from 'node:url';

/** All tunables in one place; every value is overridable by environment. */
const num = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * Extra origins allowed to open a socket.
 *
 * Normally empty. This process serves the client bundle itself, so every
 * request is same-origin and CORS never enters the picture — which is exactly
 * why the deploy has no cross-origin failure mode to debug. Set CORS_ORIGINS
 * only if you later split the client onto its own host.
 */
const corsOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const config = {
  /** Render injects PORT. Never hardcode it. */
  port: num(process.env.PORT, 3001),
  /**
   * Must be 0.0.0.0 inside a container: binding to localhost makes the service
   * unreachable from the platform's router and the health check fails.
   */
  host: process.env.HOST ?? '0.0.0.0',

  corsOrigins,
  /** True only when the client is hosted elsewhere and CORS actually matters. */
  crossOrigin: corsOrigins.length > 0,

  /** Built client bundle, served by this process in production. */
  clientDir: fileURLToPath(new URL('../../client/dist', import.meta.url)),

  /**
   * How long a dropped phone keeps its seat. Long enough to survive a tunnel,
   * a screen lock, or a wifi/cellular handoff; short enough that a player who
   * genuinely walked away frees the slot.
   */
  playerGraceMs: num(process.env.PLAYER_GRACE_MS, 60_000),

  /**
   * How long a room survives without its host. Generous, because a host
   * refresh (F5 on the TV browser) must not nuke everyone's session.
   */
  hostGraceMs: num(process.env.HOST_GRACE_MS, 120_000),

  /** Backstop against leaked rooms in a long-lived process. */
  roomMaxAgeMs: num(process.env.ROOM_MAX_AGE_MS, 6 * 60 * 60 * 1000),
  sweepIntervalMs: num(process.env.SWEEP_INTERVAL_MS, 60_000),

  /** Max join attempts per socket per window, to blunt code brute-forcing. */
  joinAttemptsPerWindow: num(process.env.JOIN_ATTEMPTS, 20),
  joinWindowMs: num(process.env.JOIN_WINDOW_MS, 30_000),
} as const;
