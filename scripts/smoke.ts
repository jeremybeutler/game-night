/**
 * End-to-end smoke test for the room layer.
 *
 * Drives a real server over real sockets — no mocks — because the things most
 * likely to break here (grace timers, socket supersession, broadcast fan-out)
 * only exist at the transport boundary.
 *
 *   npm run dev:server        # in one terminal
 *   npm run smoke             # in another
 */
import { io, type Socket } from 'socket.io-client';
import {
  EVENTS,
  MAX_PLAYERS_PER_ROOM,
  type ClientToServerEvents,
  type CreateRoomResult,
  type JoinRoomResult,
  type Result,
  type RoomSnapshot,
  type ServerToClientEvents,
} from '@gn/shared';

const URL = process.env.SERVER_URL ?? 'http://localhost:3001';
type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail?: unknown): void {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${label}`, detail ?? '');
  }
}

function connect(): Promise<AppSocket> {
  return new Promise((resolve, reject) => {
    const socket: AppSocket = io(URL, { transports: ['websocket'], forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function createRoom(socket: AppSocket): Promise<Result<CreateRoomResult>> {
  return new Promise((resolve) => socket.emit(EVENTS.HOST_CREATE_ROOM, {}, resolve));
}

function join(
  socket: AppSocket,
  code: string,
  name: string,
  session?: { playerId: string; token: string },
): Promise<Result<JoinRoomResult>> {
  return new Promise((resolve) =>
    socket.emit(
      EVENTS.PLAYER_JOIN_ROOM,
      { code, name, ...(session ? { session } : {}) },
      resolve,
    ),
  );
}

async function main(): Promise<void> {
  console.log(`\nSmoke test against ${URL}\n`);

  /* ---------------------------------------------------------------- */
  console.log('room creation');
  const host = await connect();
  const created = await createRoom(host);
  check('host creates a room', created.ok);
  if (!created.ok) throw new Error('cannot continue without a room');

  const code = created.data.snapshot.code;
  check('code is 4 letters', /^[A-Z]{4}$/.test(code), code);
  check('code avoids I and O', !/[IO]/.test(code), code);
  check('room starts empty', created.data.snapshot.players.length === 0);

  // The host screen is the live roster, so track what it actually receives.
  let hostSnapshot: RoomSnapshot = created.data.snapshot;
  host.on(EVENTS.ROOM_SNAPSHOT, (snap) => {
    hostSnapshot = snap;
  });

  /* ---------------------------------------------------------------- */
  console.log('\njoining');
  const alice = await connect();
  const aliceJoin = await join(alice, code, 'Alice');
  check('first player joins', aliceJoin.ok);
  if (!aliceJoin.ok) throw new Error('join failed');
  const aliceSession = aliceJoin.data.session;

  await sleep(100);
  check('host sees 1 player live', hostSnapshot.players.length === 1, hostSnapshot.players);

  const bob = await connect();
  check('lowercase code is accepted', (await join(bob, code.toLowerCase(), 'Bob')).ok);
  await sleep(100);
  check('host sees 2 players', hostSnapshot.players.length === 2);

  /* ---------------------------------------------------------------- */
  console.log('\nrejections');
  const stranger = await connect();
  const dupe = await join(stranger, code, 'alice ');
  check(
    'duplicate name rejected (case/space insensitive)',
    !dupe.ok && dupe.error.code === 'NAME_TAKEN',
    dupe,
  );

  const badCode = await join(stranger, 'ZZZZ', 'Nobody');
  check(
    'unknown code rejected',
    !badCode.ok && badCode.error.code === 'ROOM_NOT_FOUND',
    badCode,
  );

  const malformed = await join(stranger, '12', 'Nobody');
  check(
    'malformed code rejected',
    !malformed.ok && malformed.error.code === 'INVALID_CODE',
    malformed,
  );

  const blankName = await join(stranger, code, '   ');
  check(
    'blank name rejected',
    !blankName.ok && blankName.error.code === 'INVALID_NAME',
    blankName,
  );

  /* ---------------------------------------------------------------- */
  console.log('\ncapacity');
  const fillers: AppSocket[] = [];
  for (let i = hostSnapshot.players.length; i < MAX_PLAYERS_PER_ROOM; i += 1) {
    const socket = await connect();
    fillers.push(socket);
    const result = await join(socket, code, `Player${i}`);
    if (!result.ok) check(`filler ${i} joined`, false, result);
  }
  await sleep(150);
  check(
    `room holds exactly ${MAX_PLAYERS_PER_ROOM}`,
    hostSnapshot.players.length === MAX_PLAYERS_PER_ROOM,
    hostSnapshot.players.length,
  );

  const overflow = await connect();
  const rejected = await join(overflow, code, 'OneTooMany');
  check('13th player rejected', !rejected.ok && rejected.error.code === 'ROOM_FULL', rejected);
  overflow.close();

  /* ---------------------------------------------------------------- */
  console.log('\nreconnection');
  alice.close();
  await sleep(300);
  const aliceOffline = hostSnapshot.players.find((p) => p.name === 'Alice');
  check('dropped player marked offline, not removed', aliceOffline?.connected === false);
  check(
    'roster size unchanged during grace window',
    hostSnapshot.players.length === MAX_PLAYERS_PER_ROOM,
  );

  // Same name + code, no token: the "my phone died" path.
  const aliceAgain = await connect();
  const byName = await join(aliceAgain, code, 'Alice');
  check('rejoin by name restores the seat', byName.ok && byName.data.reconnected);
  check(
    'restored seat keeps the same player id',
    byName.ok && byName.data.session.playerId === aliceSession.playerId,
  );
  await sleep(150);
  check(
    'no duplicate player created',
    hostSnapshot.players.filter((p) => p.name === 'Alice').length === 1,
    hostSnapshot.players.map((p) => p.name),
  );
  check('rejoined player shows connected',
    hostSnapshot.players.find((p) => p.name === 'Alice')?.connected === true);

  // Token path: reconnect while the old socket is still open (mobile handoff).
  const aliceThird = await connect();
  const byToken = await join(aliceThird, code, 'Alice', {
    playerId: aliceSession.playerId,
    token: aliceSession.token,
  });
  check('rejoin by token supersedes the live socket', byToken.ok && byToken.data.reconnected);
  await sleep(150);
  check(
    'still exactly one Alice',
    hostSnapshot.players.filter((p) => p.name === 'Alice').length === 1,
  );

  const forged = await connect();
  const badToken = await join(forged, code, 'Alice', {
    playerId: aliceSession.playerId,
    token: 'not-the-real-token',
  });
  check(
    'forged session token rejected',
    !badToken.ok && badToken.error.code === 'INVALID_SESSION',
    badToken,
  );
  forged.close();

  /* ---------------------------------------------------------------- */
  console.log('\nleaving and closing');
  const before = hostSnapshot.players.length;
  await new Promise<void>((resolve) =>
    bob.emit(EVENTS.PLAYER_LEAVE_ROOM, () => resolve()),
  );
  await sleep(150);
  check('explicit leave removes immediately', hostSnapshot.players.length === before - 1);

  const closeSeen = new Promise<boolean>((resolve) => {
    aliceThird.once(EVENTS.ROOM_CLOSED, (payload) => resolve(payload.reason === 'host-closed'));
    setTimeout(() => resolve(false), 2_000);
  });
  await new Promise<void>((resolve) => host.emit(EVENTS.HOST_CLOSE_ROOM, () => resolve()));
  check('players are told the room closed', await closeSeen);

  const afterClose = await join(await connect(), code, 'TooLate');
  check(
    'closed room cannot be joined',
    !afterClose.ok && afterClose.error.code === 'ROOM_NOT_FOUND',
    afterClose,
  );

  /* ---------------------------------------------------------------- */
  for (const socket of [host, bob, stranger, aliceAgain, aliceThird, ...fillers]) {
    socket.close();
  }

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('\nsmoke test crashed:', error);
  process.exit(1);
});
