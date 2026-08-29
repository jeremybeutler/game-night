import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EVENTS,
  parsePlayerName,
  parseRoomCode,
  type AppError,
  type JoinRoomResult,
  type PublicPlayer,
  type Result,
} from '@gn/shared';
import { emitWithAck, getSocket } from '../lib/socket';
import { playerSession } from '../lib/session';
import { useRoomConnection } from './useRoomConnection';

export type PlayerStatus = 'idle' | 'joining' | 'joined';

/**
 * Phone client state machine.
 *
 * Join and rejoin are the same call — the server decides whether the stored
 * session restores a seat or a new one is created, so the client never has to
 * guess which situation it is in.
 */
export function usePlayerRoom() {
  const socket = getSocket();
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [self, setSelf] = useState<PublicPlayer | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [reconnected, setReconnected] = useState(false);
  /** Set when an automatic rejoin finds the room gone — server restart, or
   *  the host closed up while this phone was asleep. */
  const [roomEnded, setRoomEnded] = useState(false);

  const rejoinRef = useRef<() => void>(() => undefined);
  const rejoining = useRef(false);

  const connection = useRoomConnection(() => rejoinRef.current());

  const submitJoin = useCallback(
    async (code: string, name: string, silent: boolean): Promise<boolean> => {
      const stored = playerSession.load();
      // Only replay the token when it belongs to the room being joined —
      // otherwise a stale token from last night's game gets rejected.
      const session =
        stored && stored.roomCode === code.toUpperCase()
          ? { playerId: stored.playerId, token: stored.token }
          : undefined;

      try {
        const result = await emitWithAck<Result<JoinRoomResult>>((ack) =>
          socket.emit(
            EVENTS.PLAYER_JOIN_ROOM,
            { code, name, ...(session ? { session } : {}) },
            ack,
          ),
        );

        if (!result.ok) {
          // A silent rejoin that fails means the seat is genuinely gone; drop
          // the credentials so the player gets a clean join form.
          if (silent) {
            playerSession.clear();
            setSelf(null);
            // The room vanishing is not the player's mistake, so it gets its
            // own plain-language message instead of a raw error code.
            const vanished =
              result.error.code === 'ROOM_NOT_FOUND' ||
              result.error.code === 'ROOM_CLOSED' ||
              result.error.code === 'INVALID_SESSION';
            setRoomEnded(vanished);
            setError(vanished ? null : result.error);
          } else {
            setError(result.error);
          }
          setStatus('idle');
          return false;
        }

        playerSession.save(result.data.session);
        setRoomEnded(false);
        setSelf(result.data.self);
        setReconnected(result.data.reconnected);
        connection.applySnapshot(result.data.snapshot);
        setStatus('joined');
        setError(null);
        return true;
      } catch (thrown) {
        setError({
          code: 'INTERNAL',
          message:
            thrown instanceof Error ? thrown.message : 'Could not reach the server.',
        });
        setStatus('idle');
        return false;
      }
    },
    [socket, connection],
  );

  /** Explicit join from the form. Validates locally first for instant feedback. */
  const join = useCallback(
    async (rawCode: string, rawName: string): Promise<boolean> => {
      const code = parseRoomCode(rawCode);
      if (!code.ok) {
        setError(code.error);
        return false;
      }
      const name = parsePlayerName(rawName);
      if (!name.ok) {
        setError(name.error);
        return false;
      }
      setStatus('joining');
      setError(null);
      setRoomEnded(false);
      return submitJoin(code.data, name.data, false);
    },
    [submitJoin],
  );

  /** Automatic rejoin after a reconnect or a page refresh. */
  const rejoin = useCallback(async (): Promise<void> => {
    const stored = playerSession.load();
    if (!stored || rejoining.current) return;
    rejoining.current = true;
    setStatus('joining');
    try {
      await submitJoin(stored.roomCode, stored.name, true);
    } finally {
      rejoining.current = false;
    }
  }, [submitJoin]);

  rejoinRef.current = () => void rejoin();

  /**
   * The host closed the room (or abandoned it) while we were connected. Drop
   * the stored session immediately: keeping it would make the next reconnect
   * attempt a doomed rejoin against a room that no longer exists.
   */
  useEffect(() => {
    if (!connection.closed) return;
    playerSession.clear();
    setSelf(null);
    setStatus('idle');
    setRoomEnded(true);
  }, [connection.closed]);

  const leave = useCallback(async (): Promise<void> => {
    await emitWithAck<Result<null>>((ack) =>
      socket.emit(EVENTS.PLAYER_LEAVE_ROOM, ack),
    ).catch(() => undefined);
    playerSession.clear();
    connection.reset();
    setSelf(null);
    setReconnected(false);
    setStatus('idle');
  }, [socket, connection]);

  return {
    ...connection,
    status,
    self,
    reconnected,
    roomEnded,
    error: error ?? connection.serverError,
    hasStoredSession: playerSession.load() !== null,
    join,
    leave,
    dismissError: (): void => {
      setError(null);
      connection.clearServerError();
    },
  };
}
