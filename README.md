# Game night

Jackbox-style party games. A laptop or TV shows the shared host screen; up to 12 players
join on their phones with a 4-letter room code. Three game modes plug into one shared
room/round/timer/scoring layer.

Node + Express + Socket.IO, React + Vite + Tailwind, TypeScript throughout. Room state
lives in memory, keyed by room code. No database. Deploys to Render as a **single web
service**.

> **Stage 1 of 6 is complete: room infrastructure.** Create, join by code, live player
> list, reconnect, disconnect handling — plus the host landing, host lobby, and the two
> phone screens that belong to the room layer (P1 Join, P2 Waiting). No game logic yet;
> the three game cards render from the catalogue and report themselves unavailable.

---

## Quick start

```bash
npm install
npm run dev
```

Host screen at http://localhost:5173, phone at http://localhost:5173/play. Vite proxies
`/socket.io`, `/api`, and `/health` to the API on :3001, so **dev is same-origin exactly
like production** — the client has no API URL anywhere in it.

Production shape locally (one process serving everything):

```bash
npm run build && npm start
```

| Command | Does |
| --- | --- |
| `npm run dev` | API (watch) + Vite dev server |
| `npm run build` | Builds the client into `client/dist` |
| `npm start` | Single process: API + static client |
| `npm run typecheck` | `tsc --noEmit` across all three workspaces |
| `npm run smoke` | 26-assertion end-to-end socket test |

---

## The socket event contract

`shared/src/events.ts` is the single source of truth. Both sides import it, so renaming
an event is a compile error on both sides rather than a runtime mystery. **This contract
is stable for the rest of the build** — stages 2–6 add `game:*` payloads, not new
room-layer events.

Naming is `namespace:verbNoun`:

| Namespace | Meaning |
| --- | --- |
| `host:*` | commands only the host screen may send |
| `player:*` | commands only a phone may send |
| `room:*` | server-authored room-layer broadcasts |
| `game:*` | the pass-through channel reserved for game modes |

### Commands (client → server, acknowledged)

| Event | Payload | Ack |
| --- | --- | --- |
| `host:createRoom` | `{gameModeId?}` | `{snapshot, hostToken}` |
| `host:resumeRoom` | `{code, hostToken}` | `{snapshot, hostToken}` |
| `host:closeRoom` | — | `null` |
| `host:startGame` | `{gameModeId}` | `RoomSnapshot` |
| `host:endGame` | — | `RoomSnapshot` |
| `player:joinRoom` | `{code, name, session?}` | `{session, self, snapshot, reconnected}` |
| `player:leaveRoom` | — | `null` |
| `room:sync` | — | `RoomSnapshot` |
| `game:action` | `{type, payload?}` | `null` |

Every ack returns `Result<T>` — `{ok: true, data}` or `{ok: false, error: {code, message}}`.
Errors are values, not exceptions: a socket ack has nowhere to throw to. Clients switch
on `error.code`, never on message text. The full code set is in `shared/src/errors.ts`
(`ROOM_NOT_FOUND`, `ROOM_FULL`, `NAME_TAKEN`, `INVALID_NAME`, `INVALID_CODE`,
`INVALID_SESSION`, `NOT_HOST`, `RATE_LIMITED`, …).

### Broadcasts (server → client)

| Event | Payload | Purpose |
| --- | --- | --- |
| `room:snapshot` | `RoomSnapshot` | **the only thing that mutates client state** |
| `room:playerJoined` | `{player, reconnected}` | transient UI — toasts, animations |
| `room:playerLeft` | `{playerId, name, reason}` | transient UI |
| `room:playerConnection` | `{playerId, connected}` | transient UI |
| `room:closed` | `{code, reason}` | room is gone; reason explains why |
| `game:event` | `{type, payload?}` | game modes only |
| `server:error` | `AppError` | out-of-band failure |

`room:snapshot` carries the **entire** room state, so a late or reconnecting client needs
no event replay — it just takes the latest snapshot. Rooms cap at 12 players, so the
payload stays tiny. Every snapshot carries a `version`; clients discard older ones, which
makes out-of-order delivery after a reconnect a non-issue.

### Flow

```
host                          server                        phones
 ── host:createRoom ─────────►
                               allocate unused 4-letter code
 ◄── ack {snapshot, hostToken}
                                        ◄──── player:joinRoom {code, name, session?}
                                              resolve seat (see Reconnection)
                                        ────► ack {session, self, snapshot, reconnected}
 ◄── room:playerJoined ────────
 ◄── room:snapshot ────────────         ────► room:snapshot   (roster re-renders live)

phone drops
                               mark connected:false, start 60s grace
 ◄── room:playerConnection ────                (seat dims on the host, stays held)

phone returns (new socket id)
                                        ◄──── player:joinRoom {code, name, session}
                                              token matches → same seat, cancel timer
 ◄── room:snapshot ────────────         ────► ack {reconnected: true}
```

---

## Architecture

```
shared/    the wire contract + game catalogue — imported by BOTH sides
server/    Express + Socket.IO, authoritative room state
client/    React host screen + phone client
scripts/   end-to-end smoke test
```

Three server layers, each ignorant of the ones around it:

```
socket/     transport adapter — untrusted payload in, Result out
  ↓ calls
rooms/      authoritative state. Never imports Socket.IO.
  ↕ bridged by GameRuntime
game/       the plug point. Never imports sockets.
```

`RoomService` reports what happened through a `RoomListener` interface that the socket
layer implements with `io.to(...).emit(...)`. Two payoffs: room rules are unit-testable
with no I/O, and swapping the in-memory `Map` for Redis later touches one file. Rule of
thumb: **if you're writing an `if` about players or capacity in `socket/`, it belongs in
`rooms/`.**

### Adding a game mode (stages 2, 4, 5)

Nothing in `rooms/` or `socket/` imports a concrete mode.

1. Create `server/src/game/modes/<id>/` implementing `GameMode` from `game/GameMode.ts`.
2. Register it in `game/registry.ts` — the only existing file you touch.
3. It immediately becomes `available` in `GET /api/game-modes`, and the lobby card goes
   live.

A mode gets a `GameModeContext` with the room facts it may read and exactly four things
it may do: `broadcast`, `sendToPlayer` (private prompts, secret roles — this is how the
Faker gets a different prompt with no tell), `sendToHost` (shared-display content), and
`endGame`. It cannot reach the Socket.IO server, mutate the roster, or close the room, so
a buggy mode degrades into a bad round rather than a corrupted lobby — `GameRuntime.guard`
catches a throwing mode and drops the room back to the lobby.

State is owned by the room and handed back on every call, so modes are stateless
singletons and one process runs many rooms of the same mode.

---

## Design system

Tokens live in `client/src/index.css` under `@theme`. Inter for anything said out loud,
Space Mono (caps) for machine chrome — codes, timers, counts, labels.

**One accent per game**, applied only to the game badge, prompt emphasis, active borders,
and primary buttons. Shell, chrome, timer, and scoreboard are identical across all three
modes. Accents live in the shared catalogue (`shared/src/games.ts`) so the server and both
clients agree on them.

### `HostStage`

The host screen is designed at exactly 1920 × 1080, so that is what it renders — then the
whole stage is uniformly scaled to fit whatever it is plugged into. Every host screen uses
the design's absolute pixel values verbatim (a 150px room code is literally
`fontSize: 150`), with no responsive guesswork and no chance of a layout reflowing
differently on someone's 4K TV than it did in the mock. Letterboxing happens in page black,
which is what surrounds the stage in the design anyway.

Phones deliberately do **not** do this: their layout is genuinely fluid, and scaling a
phone screen would give unreadable or comically large text depending on the device.

---

## Reconnection

`RoomService.joinRoom` is one entry point for both first joins and rejoins, resolving in
order:

1. **Session token matches** → restore that exact seat. Survives a rename.
2. **Same name, seat idle** → restore by name. The "my phone died" path the spec asks for.
3. **Same name, seat live** → `NAME_TAKEN`.
4. **Otherwise** → new seat, subject to the 12-player cap.

Step 2 is a deliberate trade-off: anyone who knows the code and can see a disconnected
name could claim that seat. That is what a party game wants (phones die, people retype
names), and the blast radius is one lobby. Step 1 makes the common case exact.

Two details that matter in practice:

- **Grace windows, not immediate eviction.** A dropped phone keeps its seat for 60s and
  dims on the host screen rather than vanishing. The host gets 120s, so an F5 on the TV
  browser is invisible to players.
- **Socket supersession.** On mobile the server usually learns about a drop *late*, so a
  rejoin often arrives while the dead socket is still open. `attach()` evicts the old
  socket rather than rejecting the new one.

Client side: Socket.IO restores the *transport*, but the server sees a brand-new socket id
with no idea which seat it held. `useRoomConnection` replays the stored session on every
`connect` — that is what turns a transport reconnect into a session restore. Credentials
live in `localStorage`, not `sessionStorage`, which iOS Safari discards when it evicts a
backgrounded tab — exactly when a player most needs it.

---

## Deployment (Render)

`render.yaml` is a blueprint: push to GitHub, then **New → Blueprint** in Render.

**One service.** Express serves `client/dist` with an SPA fallback for `/play`. One origin
means no CORS, no separate static host, and the socket connects back to wherever the page
came from. CORS stays off unless you explicitly set `CORS_ORIGINS`.

**No hardcoded hosts.** `io()` takes no URL — same origin, always. Over HTTPS the upgrade
is WSS automatically. The server binds `0.0.0.0` (binding localhost in a container fails
the health check) and reads `PORT` from the environment.

**WebSocket, not polling.** The client lists `['websocket', 'polling']` in that order and
warns in dev if it lands on polling. The server logs every connection's transport, so a
misbehaving proxy shows up as a log line rather than "the game feels laggy".

**Cold starts.** The free tier sleeps after ~15 min idle and takes 30–60s to wake.
`useServerWake` pings `/health` and, after 2.5s without a connection, the host landing says
*"Waking the server up · first load takes up to a minute"* in the stage's own voice. It
gives up after 90s and says so.

**Restarts wipe state.** A client whose stored room no longer exists gets *"This room has
ended"* and a clean join form; stored credentials are cleared on `room:closed` so a phone
never retries against a dead room. `SIGTERM` closes rooms first, so clients get
`room:closed` rather than a silent socket drop.

Note `buildCommand: npm ci --include=dev` — with `NODE_ENV=production` set, npm would
otherwise skip Vite and the build would fail. `tsx` is a server runtime dependency for the
same reason.

---

## Deviations from the mock

Flagged rather than silently absorbed:

- **Join URL.** The mock shows `gamenight.fun`; the lobby shows the real origin plus
  `/play`. The path removes host/phone ambiguity, and the QR carries the code so scanning
  skips typing entirely.
- **Card meta.** The mock's Vibelash pill reads `3 ROUNDS · 15 MIN` and Friend trivia reads
  `1 ROUND EACH`; the written spec says `10 MIN` and `2 QUESTIONS EACH · 15 MIN`. The spec
  wins.
- **Round counts.** Mock screens read "ROUND 2 OF 5" for Vibelash; the spec says 3 rounds
  and "ROUND 2 OF 3". The spec wins — it is configurable either way.
- **Name length.** Set to 12, because the join screen says "Twelve characters" out loud.
- **QR placeholder** is now a real QR encoding `/play?code=XXXX`.

---

## Verification

- `npm run typecheck` clean across all three workspaces.
- `npm run smoke` — **26/26**, against both the dev setup and the built single-service
  shape. Real server, real sockets, no mocks: creation, live roster fan-out, duplicate and
  malformed input rejection, the 12-player cap, offline-not-removed, rejoin by name, rejoin
  by token, forged-token rejection, leave, and close.
- Browser-verified: landing → lobby → phone join, host roster updating live, host resume
  after a page reload, and `transport=websocket` in the server log (no polling fallback).
