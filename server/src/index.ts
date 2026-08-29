import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { log } from './logger.js';
import { createSocketServer } from './socket/index.js';
import { gameCatalogue, registerBuiltInGameModes } from './game/registry.js';

registerBuiltInGameModes();

const app = express();

// Behind Render's proxy, so req.protocol/req.ip reflect the original request.
app.set('trust proxy', 1);

if (config.crossOrigin) app.use(cors({ origin: config.corsOrigins }));
app.use(express.json());

const httpServer = createServer(app);
const { io, rooms } = createSocketServer(httpServer);

/**
 * Health check. Deliberately trivial and dependency-free: on a free tier this
 * is also the endpoint the client pings to wake a sleeping instance, so it
 * must answer the instant the process is up.
 */
app.get('/health', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'ok', uptimeSec: Math.round(process.uptime()), ...rooms.stats });
});

/**
 * The lobby's game picker. Returns all three games with an `available` flag,
 * so a mode that is designed but not yet built still renders its card.
 */
app.get('/api/game-modes', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(gameCatalogue());
});

/**
 * Serve the built client from this same process.
 *
 * One service means one origin: no CORS, no separate static host, and the
 * socket connects back to wherever the page came from. In dev this directory
 * does not exist and Vite serves the client instead, proxying /socket.io here.
 */
const hasClientBundle = existsSync(join(config.clientDir, 'index.html'));

if (hasClientBundle) {
  app.use(
    express.static(config.clientDir, {
      // Hashed asset filenames are safe to cache hard; index.html never is.
      setHeaders: (res, path) => {
        if (path.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      },
      maxAge: '1y',
      index: false,
    }),
  );

  // SPA fallback: /host and /play are client routes, so a cold load or a
  // refresh on either must still return index.html.
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile(join(config.clientDir, 'index.html'));
  });
} else {
  log.warn('no client bundle found; API and sockets only', { dir: config.clientDir });
}

httpServer.listen(config.port, config.host, () => {
  log.info('server listening', {
    host: config.host,
    port: config.port,
    servingClient: hasClientBundle,
    crossOrigin: config.crossOrigin,
  });
});

/**
 * Close rooms before the process dies so every client gets a `room:closed`
 * instead of a silent socket drop and a spinner that never resolves. Render
 * sends SIGTERM on both deploys and idle-sleep.
 */
let shuttingDown = false;
const shutdown = (signal: string): void => {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info('shutting down', { signal });
  rooms.shutdown();
  void io.close(() => {
    httpServer.close(() => process.exit(0));
  });
  // Don't hang forever on a stuck socket.
  setTimeout(() => process.exit(0), 5_000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
