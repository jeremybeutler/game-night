# Game night

Jackbox-style party games. A laptop or TV shows the shared host screen; up to 12 players
join on their phones with a 4-letter room code. Three game modes plug into one shared
room/round/timer/scoring layer.

Node + Express + Socket.IO, React + Vite + Tailwind, TypeScript throughout. Room state
lives in memory, keyed by room code. No database. Deploys to Render as a **single web
service**.

**All six stages are complete**: room infrastructure, the design system, all three game
modes, deployment config, and cross-game session scoring.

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
| `npm run smoke` | room-layer socket test (26 assertions) |
| `npm run test:rules` | pure game rules — scoring, pairing, planning (64) |
| `npm run test:games` | full games over real sockets (68) |
| `npm test` | typecheck + rules |
| `npm run check:content` | validate the prompt files (`-- --play` walks every pair) |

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

### The round engine

`GameEngine` owns the clock, the phase machine, and the score book. A mode is a
*description*, not a driver: it declares its phases (`durationMs`, `isComplete`, `next`)
and renders two views. Modes never call `setTimeout`, never track "has everyone answered
yet", and never format a countdown — which is why there is one implementation of rounds,
timers, and scoring rather than three.

Two details worth knowing:

- **Timers are absolute deadlines, not ticks.** The server sends `{endsAt, durationMs}`
  and clients count down locally. A phone that misses traffic still shows the right
  number, and twelve phones cost zero per-second messages.
- **Every phone gets its own frame**, rendered independently. No phone is ever sent
  another player's view to filter client-side. This is what makes Vibin' It's private
  prompts safe.

`Collection` (in `engine/`) is the reusable pre-game phase: submission quotas, a typing
indicator, and the "can we start yet" rule. Friend Trivia needs it first, but nothing in
it is trivia-specific.

### The three games

**Vibelash** — 3 rounds (configurable). Each prompt goes to exactly two players so
answers pair head to head. With an odd player count one player writes twice, and who
that is rotates each round; benching somebody is worse at a party. Authors cannot vote
on their own matchup — enforced server-side, not just hidden. Missed deadlines get a
filler answer that can attract votes but never scores. The pool doubles each round
(800 / 1600 / 3200) and each answer takes its share of the votes rounded to the nearest
50, so a 6-2 split in round 2 pays exactly +1200 and +400.

**Vibin' It** — social deduction played in the room; the app distributes prompts and
handles voting but never records the physical answers. One Faker per round, rotated so
nobody is picked twice running. **The Faker is not told.** Their phone view is
`{kind, actionLabel, prompt}` — there is no `isFaker` field on the wire, the screen is
one component with no conditional styling and no auto-fitting type, and a test asserts
the Faker's frame and a sleuth's frame differ in the prompt string and nothing else. The
Faker votes like everyone else (not voting would be the tell) but their ballot is
excluded from the catch tally. Catch rule is `majority` by default, `unanimous`
available. Sleuths take 800 for a correct accusation; the Faker takes 500 per wrong vote
plus 1500 if uncaught.

**Friend trivia** — players are the content. Two questions each, written on a stepped
phone form. The host can start once everyone has written *at least one*, so a straggler
finishing their second never stalls the room. Questions are sampled randomly, capped at
12, and spread so no two consecutive questions are about the same person. Options are
shuffled per question. The subject sits out their own question. A correct guess pays
1000; the subject takes 300 per correct guesser, which rewards a fair question over an
impossible gotcha.

### Session scoring

Each game's points fold into `room.session` when it ends, keyed by game id, and ride on
the room snapshot. The lobby shows a running rail once a game has been played, and
"Final scores" opens the combined board with a per-game breakdown. Everyone seated gets
a per-game line including a zero, so a player who scored nothing sits at the bottom of
the board rather than vanishing from it.

### Adding a game mode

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

## Sound and music

`client/src/lib/audio.ts` is the whole audio layer, synthesised with WebAudio — no files,
no licensing, nothing to fetch on a cold start. Fourteen cues plus four adaptive music
loops in about 15&nbsp;KB of code.

**Music is host-only.** Twelve phones each playing an unsynchronised background loop would
be unbearable, so phones get short tick feedback for their own taps and nothing else.

**The music adapts rather than restarts.** Each game has one loop; layers arm and disarm on
bar lines as the phase changes — bass and a soft hat while waiting, the full kit while
writing, and a driving octave pulse with tambourine in the last ten seconds. Tempo never
changes, because changing BPM mid-game is the thing that actually sounds broken; the energy
comes from subdivision (hats move quarters → eighths → sixteenths) and density. A rise is
announced by a one-beat tom fill in the preceding bar.

Waiting states stay deliberately calm: the lobby, the beat between rounds, and Vibin' It's
reading window, where a busy groove would just be noise while people concentrate on a
prompt. The phase-to-intensity table lives in `hooks/useGameAudio.ts`.

The starting gun cuts the bed entirely for four seconds — a groove underneath fights a
countdown the whole room has to act on. Reveal stings duck the music 9&nbsp;dB rather than
cutting it. The "SOUND ON" pill in the mocks is now a real toggle, and the choice persists.

Nothing plays until a user gesture, because browsers suspend audio contexts until then.

## The narrator

`client/src/lib/narrator.ts` speaks over the host screen using the browser's speech
synthesis — the only voice available without shipping audio files or paying a TTS service
per round. **Voice quality varies enormously by browser, and it decides whether the
feature is worth having at all:**

| Browser | What you get |
| --- | --- |
| **Edge** | Microsoft's neural voices (Ryan, Andrew, Guy). Genuinely good — close to recorded VO. |
| **Chrome** | Google's network voices. Decent. |
| Anything else | Legacy SAPI voices (David, Zira, Mark). Robotic. |

So the narrator **scores the available voices and defaults itself off when the best one is
legacy**, showing "No good voice" on the toggle rather than pretending. A robotic narrator
is worse than none. Open the host screen in Edge and it turns itself on.

The writing is a host, not a heckler. Most lines explain what to do and are marked `once`,
so the rules are given at the start of a game and never repeated. Colour lines are
occasional and land only on notable outcomes — a shutout, a Faker nobody caught, a question
the whole room got wrong. Three separate brakes stop it becoming wallpaper: lines rotate
within a bank, a bank cannot repeat within 70 seconds, and nothing at all is said within
four seconds of the last line.

## Breaking the clean look

The editorial design is deliberately precise; a party game wants some mess. Six effects —
deterministic tilt, sticker shadows, film grain, chunky outlines, halftone dots, and
hand-drawn scrawl — each driven by a single CSS variable, so intensity is one decision
rather than a rewrite. Swap the class on `<html>`:

```html
<html class="gn-loose">    <!-- default: a degree or two off square -->
<html class="gn-jackbox">  <!-- full sticker-book -->
<html>                     <!-- the original editorial look -->
```

Tilt is **seeded from a stable id**, never random per render — otherwise the whole board
twitches on every state update, which is how this effect usually goes wrong. All motion is
disabled under `prefers-reduced-motion`.

Two places deliberately stay clean: **the Vibin' It prompt card**, where a texture or tilt
that rendered differently for a short Faker prompt versus a long real one would be a tell,
and **the countdown bar**, which has to be read instantly from across a room.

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
- **Vibelash host write screen.** The mock shows one big prompt, which only works if the
  whole room answers the same thing. Prompts are paired two-players-to-one, so there is
  no single prompt to show; the headline takes that slot at the same size and prompts
  appear on the matchup screen, where the mock also shows them.
- **Reveal screens drop the timer bar**, as the mock does — "Next matchup in 5…" says it
  in words, and a result screen is something to read rather than a deadline to race.
- **Two identical lies are rejected**, not just a lie matching the truth: duplicate
  options would render as duplicate buttons.
- **`host.*` game actions.** Friend Trivia needs the host to start a round early, so
  `game:action` gained a host-only namespace, role-gated in the transport. The room
  contract itself is unchanged.
- **Content is the real thing.** 60 Vibelash prompts and 43 Vibin' It pairs
  (18 hands / 13 fingers / 12 point). `npm run check:content` reports on both files;
  `-- --play` additionally walks every Vibin' It pair through a real game and asserts the
  Faker's frame stays identical to a sleuth's apart from the prompt string.

---

## Verification

- `npm run typecheck` clean across all three workspaces.
- `npm run smoke` — **26/26**, against both the dev setup and the built single-service
  shape. Real server, real sockets, no mocks: creation, live roster fan-out, duplicate and
  malformed input rejection, the 12-player cap, offline-not-removed, rejoin by name, rejoin
  by token, forged-token rejection, leave, and close.
- Browser-verified: landing → lobby → phone join, host roster updating live, host resume
  after a page reload, and `transport=websocket` in the server log (no polling fallback).
