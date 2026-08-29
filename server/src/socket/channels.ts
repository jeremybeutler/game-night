import type { RoomCode } from '@gn/shared';

/**
 * Socket.IO channel names.
 *
 * Two channels per room: everyone, and host-only. Host-only exists so a game
 * mode can push shared-display content (answers, scoreboards) without it also
 * landing on the phones, which is the whole point of the two-screen format.
 */
export const roomChannel = (code: RoomCode): string => `room:${code}`;
export const hostChannel = (code: RoomCode): string => `host:${code}`;
