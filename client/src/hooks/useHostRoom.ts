import { useCallback, useEffect, useRef, useState } from 'react';
import { EVENTS, type AppError, type CreateRoomResult, type Result } from '@gn/shared';
import { emitWithAck, getSocket } from '../lib/socket';
import { hostSession } from '../lib/session';
import { useRoomConnection } from './useRoomConnection';

export type HostStatus = 'idle' | 'working' | 'hosting';

/**
 * Host screen state machine.
 *
 * On every connect we try to reclaim the stored room first. Only if there is
 * nothing to reclaim does the host land on the "Start a room" button, so an F5
 * on the TV browser is invisible to the players.
 */
export function useHostRoom() {
  const socket = getSocket();
  const [status, setStatus] = useState<HostStatus>('idle');
  const [error, setError] = useState<AppError | null>(null);
  /** Set when a stored room turned out to be gone — usually a server restart. */
  const [roomEnded, setRoomEnded] = useState(false);

  // Indirection so the connect handler can call `resume` even though `resume`
  // itself needs the connection object. Also guards against StrictMode's
  // double-invoke firing two resumes.
  const resumeRef = useRef<() => void>(() => undefined);
  const resuming = useRef(false);

  const connection = useRoomConnection(() => resumeRef.current());

  const resume = useCallback(async (): Promise<void> => {
    const stored = hostSession.load();
    if (!stored || resuming.current) return;

    resuming.current = true;
    try {
      const result = await emitWithAck<Result<CreateRoomResult>>((ack) =>
        socket.emit(
          EVENTS.HOST_RESUME_ROOM,
          { code: stored.roomCode, hostToken: stored.hostToken },
          ack,
        ),
      );
      if (result.ok) {
        connection.applySnapshot(result.data.snapshot);
        setRoomEnded(false);
        setStatus('hosting');
      } else {
        // The room is gone: the server restarted (all state is in memory) or
        // the host grace window expired. Say so plainly and offer a new room,
        // rather than showing a raw error nobody can act on.
        hostSession.clear();
        setRoomEnded(true);
        setStatus('idle');
      }
    } catch {
      setStatus('idle');
    } finally {
      resuming.current = false;
    }
  }, [socket, connection]);

  resumeRef.current = () => void resume();

  /** Room closed out from under us — forget the token so resume stops trying. */
  useEffect(() => {
    if (!connection.closed) return;
    hostSession.clear();
    setStatus('idle');
    setRoomEnded(true);
  }, [connection.closed]);

  const createRoom = useCallback(async (): Promise<void> => {
    setStatus('working');
    setError(null);
    setRoomEnded(false);
    try {
      const result = await emitWithAck<Result<CreateRoomResult>>((ack) =>
        socket.emit(EVENTS.HOST_CREATE_ROOM, {}, ack),
      );
      if (!result.ok) {
        setError(result.error);
        setStatus('idle');
        return;
      }
      hostSession.save({
        roomCode: result.data.snapshot.code,
        hostToken: result.data.hostToken,
      });
      connection.applySnapshot(result.data.snapshot);
      setStatus('hosting');
    } catch (thrown) {
      setError({
        code: 'INTERNAL',
        message:
          thrown instanceof Error ? thrown.message : 'Could not reach the server.',
      });
      setStatus('idle');
    }
  }, [socket, connection]);

  const closeRoom = useCallback(async (): Promise<void> => {
    await emitWithAck<Result<null>>((ack) =>
      socket.emit(EVENTS.HOST_CLOSE_ROOM, ack),
    ).catch(() => undefined);
    hostSession.clear();
    connection.reset();
    setStatus('idle');
  }, [socket, connection]);

  return {
    ...connection,
    status,
    roomEnded,
    error: error ?? connection.serverError,
    createRoom,
    closeRoom,
    dismissError: (): void => {
      setError(null);
      connection.clearServerError();
    },
  };
}
