import { useEffect, useState } from 'react';
import {
  EVENTS,
  type GameEventMessage,
  type GameFrame,
  type HostView,
  type PhoneView,
} from '@gn/shared';
import { getSocket } from '../lib/socket';

/**
 * Subscribes to `game:event` and keeps the latest frame.
 *
 * The room layer's contract said `game:*` is an opaque pass-through; this is
 * the client half of that seam. One hook, two frame types, all three games —
 * so adding a mode never touches the transport.
 */
export function useHostFrame(): GameFrame<HostView> | null {
  return useFrame<HostView>('host:frame');
}

export function usePhoneFrame(): GameFrame<PhoneView> | null {
  return useFrame<PhoneView>('phone:frame');
}

function useFrame<V>(wanted: string): GameFrame<V> | null {
  const socket = getSocket();
  const [frame, setFrame] = useState<GameFrame<V> | null>(null);

  useEffect(() => {
    const onEvent = (event: GameEventMessage): void => {
      if (event.type !== wanted) return;
      setFrame(event.payload as GameFrame<V>);
    };
    // A game ending returns the room to the lobby; drop the stale frame so the
    // lobby is not briefly painted over by the last screen of the last game.
    const onSnapshot = (snapshot: { phase: string }): void => {
      if (snapshot.phase !== 'in-game') setFrame(null);
    };

    socket.on(EVENTS.GAME_EVENT, onEvent);
    socket.on(EVENTS.ROOM_SNAPSHOT, onSnapshot);
    return () => {
      socket.off(EVENTS.GAME_EVENT, onEvent);
      socket.off(EVENTS.ROOM_SNAPSHOT, onSnapshot);
    };
  }, [socket, wanted]);

  return frame;
}
