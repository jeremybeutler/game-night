import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EVENTS,
  type AppError,
  type RoomClosedPayload,
  type RoomSnapshot,
} from '@gn/shared';
import { getSocket } from '../lib/socket';

export interface RoomConnection {
  connected: boolean;
  snapshot: RoomSnapshot | null;
  closed: RoomClosedPayload | null;
  serverError: AppError | null;
  applySnapshot: (snapshot: RoomSnapshot) => void;
  reset: () => void;
  clearServerError: () => void;
}

/**
 * The shared half of both screens: connection status, the latest authoritative
 * snapshot, and room-closed handling.
 *
 * `reidentify` runs on every successful (re)connect. That is the hinge of the
 * whole reconnect story — Socket.IO restores the *transport*, but the server
 * sees a brand-new socket id with no idea which seat it held. Replaying the
 * stored session here is what turns a transport reconnect into a session
 * restore.
 */
export function useRoomConnection(reidentify?: () => void): RoomConnection {
  const socket = getSocket();
  const [connected, setConnected] = useState(socket.connected);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [closed, setClosed] = useState<RoomClosedPayload | null>(null);
  const [serverError, setServerError] = useState<AppError | null>(null);

  // Kept in a ref so changing the callback does not resubscribe the socket.
  const reidentifyRef = useRef(reidentify);
  reidentifyRef.current = reidentify;

  /** Snapshots can arrive out of order after a reconnect; version wins. */
  const applySnapshot = useCallback((next: RoomSnapshot) => {
    setSnapshot((current) =>
      current && current.code === next.code && current.version > next.version
        ? current
        : next,
    );
    setClosed(null);
  }, []);

  const reset = useCallback(() => {
    setSnapshot(null);
    setClosed(null);
    setServerError(null);
  }, []);

  const clearServerError = useCallback(() => setServerError(null), []);

  useEffect(() => {
    const onConnect = (): void => {
      setConnected(true);
      reidentifyRef.current?.();
    };
    const onDisconnect = (): void => setConnected(false);
    const onClosed = (payload: RoomClosedPayload): void => {
      setClosed(payload);
      setSnapshot(null);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on(EVENTS.ROOM_SNAPSHOT, applySnapshot);
    socket.on(EVENTS.ROOM_CLOSED, onClosed);
    socket.on(EVENTS.SERVER_ERROR, setServerError);

    // The socket may already be connected when this mounts (a second screen,
    // a route change) — in that case `connect` never fires, so identify now.
    if (socket.connected) reidentifyRef.current?.();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off(EVENTS.ROOM_SNAPSHOT, applySnapshot);
      socket.off(EVENTS.ROOM_CLOSED, onClosed);
      socket.off(EVENTS.SERVER_ERROR, setServerError);
    };
  }, [socket, applySnapshot]);

  return {
    connected,
    snapshot,
    closed,
    serverError,
    applySnapshot,
    reset,
    clearServerError,
  };
}
