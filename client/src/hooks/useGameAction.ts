import { useCallback } from 'react';
import { EVENTS, type GameActionPayload } from '@gn/shared';
import { getSocket } from '../lib/socket';

/**
 * Sends a `game:action`. Fire-and-forget: the authoritative answer always
 * comes back as the next frame, so there is nothing useful to await here.
 */
export function useGameAction(): (action: GameActionPayload) => void {
  const socket = getSocket();
  return useCallback(
    (action: GameActionPayload) => {
      socket.emit(EVENTS.GAME_ACTION, action as never, () => undefined);
    },
    [socket],
  );
}
