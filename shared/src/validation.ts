/**
 * Input rules shared by client and server.
 *
 * The client imports these to give instant feedback; the server imports the
 * exact same functions and re-validates every payload. The client's copy is a
 * convenience, never a guarantee — the server is authoritative.
 */
import { type Result, ok, err } from './errors.js';

/**
 * Room-code alphabet with `I` and `O` removed: they are indistinguishable from
 * `1` and `0` when read off a TV across the room. 24^4 = 331,776 codes.
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export const MAX_PLAYERS_PER_ROOM = 12;
export const NAME_MIN_LENGTH = 1;
/** Twelve, because the phone join screen says so out loud. */
export const NAME_MAX_LENGTH = 12;

const ROOM_CODE_PATTERN = new RegExp(
  `^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`,
);

/** Uppercase and strip anything that isn't a legal code character. */
export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '');
}

export function parseRoomCode(raw: string): Result<string> {
  const code = normalizeRoomCode(raw);
  if (!ROOM_CODE_PATTERN.test(code)) return err('INVALID_CODE');
  return ok(code);
}

/** Collapse runs of whitespace and trim — what we store and display. */
export function normalizeName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/**
 * Casefolded key used for duplicate detection only. "Sam" and "sam " are the
 * same player as far as the room is concerned, but we display what they typed.
 */
export function nameKey(raw: string): string {
  return normalizeName(raw).toLocaleLowerCase();
}

/**
 * Control characters are rejected outright: they render as nothing on the host
 * screen, so they would let two visually identical names coexist.
 */
function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function parsePlayerName(raw: string): Result<string> {
  const name = normalizeName(raw);
  if (name.length < NAME_MIN_LENGTH || name.length > NAME_MAX_LENGTH) {
    return err('INVALID_NAME');
  }
  if (hasControlChars(name)) return err('INVALID_NAME');
  return ok(name);
}

/** Stable per-player accent colour so avatars don't reshuffle on re-render. */
const PLAYER_COLORS = [
  '#f97316', '#ec4899', '#8b5cf6', '#3b82f6',
  '#06b6d4', '#10b981', '#eab308', '#ef4444',
  '#14b8a6', '#a855f7', '#f43f5e', '#22c55e',
] as const;

export function colorForPlayerId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return PLAYER_COLORS[hash % PLAYER_COLORS.length]!;
}
