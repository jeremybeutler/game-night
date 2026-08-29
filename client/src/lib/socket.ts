import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@gn/shared';

/**
 * Note the argument order: the client generic is
 * `Socket<ServerToClientEvents, ClientToServerEvents>` — listen-map first,
 * emit-map second. It is the mirror of the server's ordering.
 */
export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * One socket for the whole tab, created lazily.
 *
 * There is deliberately no server URL here. `io()` with no argument connects
 * back to the origin the page was served from, so the identical bundle works
 * on `http://localhost:5173` (Vite proxies /socket.io to the API) and on
 * `https://your-app.onrender.com` (same process serves both). Over HTTPS the
 * upgrade is WSS automatically — there is no protocol string to get wrong.
 *
 * Socket.IO reconnects on its own, but a reconnect yields a *new* socket id
 * and the server has no idea which seat it belonged to. Re-identifying after
 * that is the app's job — see `useRoomConnection`.
 */
let socket: AppSocket | null = null;

export function getSocket(): AppSocket {
  if (!socket) {
    socket = io({
      // WebSocket first, polling only as a fallback on hostile networks.
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 500,
      // A sleeping free-tier instance takes 30-60s to wake, so the backoff
      // ceiling stays well under that: we keep knocking while it boots.
      reconnectionDelayMax: 5_000,
      // Retry indefinitely: a phone in a pocket may be gone for a while.
      reconnectionAttempts: Infinity,
      timeout: 20_000,
      autoConnect: true,
    });

    if (import.meta.env.DEV) {
      socket.on('connect', () => {
        const transport = socket?.io.engine.transport.name;
        if (transport !== 'websocket') {
          console.warn(
            `[socket] connected over "${transport}" — expected websocket. ` +
              'Check the dev proxy or any intermediate proxy.',
          );
        }
      });
    }
  }
  return socket;
}

/** Which transport we ended up on, for the diagnostics readout. */
export function currentTransport(): string | null {
  return socket?.connected ? socket.io.engine.transport.name : null;
}

/**
 * Nudge the API awake.
 *
 * On a free tier the instance sleeps after ~15 minutes idle; the first request
 * blocks for 30-60s while it boots. Hitting /health explicitly lets the UI say
 * "waking up" instead of showing a dead socket and a spinner.
 */
export async function pingHealth(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch('/health', {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Promise wrapper over an acknowledgement, so handlers can use async/await. */
export function emitWithAck<TResult>(
  emit: (ack: (result: TResult) => void) => void,
  timeoutMs = 15_000,
): Promise<TResult> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('The server did not respond. Check your connection.')),
      timeoutMs,
    );
    emit((result) => {
      clearTimeout(timer);
      resolve(result);
    });
  });
}
