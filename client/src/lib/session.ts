import type { PlayerSession, RoomCode } from '@gn/shared';

/**
 * Reconnect credentials, persisted so a refresh, a locked screen, or an
 * accidental back-navigation does not cost you your seat.
 *
 * localStorage (not sessionStorage) on purpose: iOS Safari discards session
 * storage when it evicts a backgrounded tab, which is exactly the moment a
 * player most needs their seat back.
 */
const PLAYER_KEY = 'party:player-session';
const HOST_KEY = 'party:host-session';

export interface HostSession {
  roomCode: RoomCode;
  hostToken: string;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    // Private mode, disabled storage, or corrupt JSON. Degrade to no session.
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Non-fatal: the player just loses reconnect-by-token and falls back to
    // reconnect-by-name, which the server also supports.
  }
}

function clear(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export const playerSession = {
  load: (): PlayerSession | null => read<PlayerSession>(PLAYER_KEY),
  save: (session: PlayerSession): void => write(PLAYER_KEY, session),
  clear: (): void => clear(PLAYER_KEY),
};

export const hostSession = {
  load: (): HostSession | null => read<HostSession>(HOST_KEY),
  save: (session: HostSession): void => write(HOST_KEY, session),
  clear: (): void => clear(HOST_KEY),
};
