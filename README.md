# Game Night

**A real-time multiplayer party game platform.** A laptop or TV shows the shared host
screen; up to 12 players join from their phones with a 4-letter room code. Three original
game modes run on one shared engine for rooms, rounds, timers and scoring.

`TypeScript` · `React` · `Node.js` · `Express` · `Socket.IO` · `Vite` · `Tailwind` · `Render`

---

## What this project demonstrates

| | |
| --- | --- |
| **Real-time systems** | Authoritative server state over WebSockets, versioned snapshots so late or reconnecting clients never need an event replay, and absolute-deadline timers so 12 phones cost zero per-second messages. |
| **Resilience on real networks** | Seat grace windows, socket supersession for phones that drop and rejoin before the server notices, session restore across iOS tab eviction, and a cold-start "waking the server" flow for free hosting. |
| **Clean, extensible architecture** | Transport, room and game layers that don't import each other. A new game mode is one folder plus one registry line; a buggy mode degrades to a bad round instead of a corrupted lobby. |
| **Type-safe contracts** | One shared event contract imported by client and server, so renaming an event is a compile error on both sides. Errors are typed values with stable codes, never thrown across the socket. |
| **Security by construction** | Each phone gets its own rendered view; no client is ever sent another player's private data to filter locally. In the social-deduction mode a test asserts the secret player's screen differs from everyone else's in nothing but the prompt text. |
| **Testing** | 158 automated checks: pure rules tests, room-layer socket tests, and full games played over real sockets against both the dev and production builds. |
| **Product polish** | A 1920×1080 host stage that scales to any TV, synthesized adaptive music (no audio files), phone haptics, reduced-motion support, and a small design system with per-game accents. |

## The games

- **Vibelash**: head-to-head answers to prompts, voted on by the room, with escalating point pools.
- **Vibin' It**: social deduction; one player secretly gets a different prompt and the room tries to spot them.
- **Friend Trivia**: players write questions about themselves, and everyone else guesses.

## Architecture

```
shared/    wire contract + game catalogue (imported by both sides)
server/    Express + Socket.IO, authoritative room state
  socket/    transport adapter: untrusted payload in, Result out
  rooms/     room rules; never imports Socket.IO
  game/      round engine + game modes; never imports sockets
client/    React host screen + phone client
scripts/   smoke, rules and full-game tests
```

Rooms live in memory behind a single `RoomService`, so moving to Redis later touches one file.
Production is one Render web service: Express serves the built client and the socket on the
same origin, so there is no CORS and no hard-coded host.

## Run it locally

```bash
npm install
npm run dev
```

Host screen: http://localhost:5173 · Phone: http://localhost:5173/play

| Command | Does |
| --- | --- |
| `npm run dev` | API (watch) + Vite dev server |
| `npm run build && npm start` | Production shape: one process serving API + client |
| `npm test` | Typecheck + rules tests |
| `npm run smoke` | Room-layer socket tests |
| `npm run test:games` | Full games over real sockets |

## Further reading

The full engineering notes (socket event contract, reconnection rules, round engine, audio
design, deployment details and design trade-offs) are in [docs/ENGINEERING.md](docs/ENGINEERING.md).

---

Built by **Jeremy Beutler**. Interested in something similar for your team or product? [Get in touch](https://github.com/jeremybeutler).
