/**
 * Content check.
 *
 * Two passes:
 *   1. Load both prompt files through the real loaders and report on them.
 *   2. With `--play`, run every Vibin' It prompt pair through an actual game,
 *      asserting the Faker's frame and a sleuth's frame stay structurally
 *      identical across all of them — not just the handful a normal test run
 *      happens to sample.
 *
 *   npm run check:content            # offline report
 *   npm run check:content -- --play  # needs a server running
 */
import { io, type Socket } from 'socket.io-client';
import {
  EVENTS,
  type ClientToServerEvents,
  type CreateRoomResult,
  type GameEventMessage,
  type GameFrame,
  type HostView,
  type PhoneView,
  type Result,
  type RoomSnapshot,
  type ServerToClientEvents,
} from '@gn/shared';
import { loadVibelashPrompts, loadVibinitPrompts } from '../server/src/game/content.js';

const vl = loadVibelashPrompts();
const vi = loadVibinitPrompts();

console.log(`\nvibelash: ${vl.length} prompts, ${vl[0]!.id} -> ${vl[vl.length - 1]!.id}`);
const longestVl = vl.reduce((a, b) => (a.text.length > b.text.length ? a : b));
console.log(`  longest ${longestVl.text.length} chars: ${longestVl.text}`);

console.log(`\nvibinit: ${vi.length} prompts`);
for (const type of ['hands', 'fingers', 'point'] as const) {
  const set = vi.filter((p) => p.actionType === type);
  console.log(
    `  ${type.padEnd(8)}${set.length} prompts | longest real ${Math.max(
      ...set.map((p) => p.real.length),
    )} | longest faker ${Math.max(...set.map((p) => p.faker.length))}`,
  );
}
const longestVi = vi.reduce((a, b) =>
  Math.max(a.real.length, a.faker.length) > Math.max(b.real.length, b.faker.length) ? a : b,
);
console.log(
  `  longest string overall: ${Math.max(longestVi.real.length, longestVi.faker.length)} chars`,
);

// The Faker's prompt is usually the shorter one. That asymmetry is exactly what
// the prompt screen must not expose through auto-sizing type.
const shorter = vi.filter((p) => p.faker.length < p.real.length).length;
console.log(`  faker prompt is shorter than real in ${shorter} of ${vi.length} pairs`);

if (!process.argv.includes('--play')) {
  console.log('\n(pass --play to run every pair through a real game)\n');
  process.exit(0);
}

/* ------------------------------------------------------------------------ */

const URL = process.env.SERVER_URL ?? 'http://localhost:3001';
type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const connect = (): Promise<AppSocket> =>
  new Promise((resolve, reject) => {
    const socket: AppSocket = io(URL, { transports: ['websocket'], forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function playEveryPrompt(): Promise<void> {
  console.log(`\nPlaying all ${vi.length} Vibin' It prompt pairs against ${URL}…`);

  const host = await connect();
  const created = await new Promise<Result<CreateRoomResult>>((resolve) =>
    host.emit(EVENTS.HOST_CREATE_ROOM, {}, resolve),
  );
  if (!created.ok) throw new Error('could not create room');
  const code = created.data.snapshot.code;

  const reveals: Array<Extract<HostView, { kind: 'vibinit.reveal' }>> = [];
  host.on(EVENTS.GAME_EVENT, (event: GameEventMessage) => {
    if (event.type !== 'host:frame') return;
    const frame = event.payload as GameFrame<HostView>;
    if (frame.view.kind === 'vibinit.reveal') reveals.push(frame.view);
  });

  const names = ['Sam', 'Priya', 'Dev', 'Nina'];
  const seen = new Map<string, Array<GameFrame<PhoneView>>>();

  for (const name of names) {
    const socket = await connect();
    seen.set(name, []);
    socket.on(EVENTS.GAME_EVENT, (event: GameEventMessage) => {
      if (event.type !== 'phone:frame') return;
      const frame = event.payload as GameFrame<PhoneView>;
      if (frame.view.kind === 'vibinit.prompt' && frame.phase === 'cue') {
        const list = seen.get(name)!;
        // One entry per round: the frame is republished on roster changes.
        if (!list.some((f) => f.chrome === frame.chrome)) list.push(frame);
      }
      if (frame.view.kind === 'vibinit.vote' && !frame.view.votedFor) {
        const view = frame.view;
        const target = view.candidates.find((c) => c.id !== view.selfId);
        if (target) {
          socket.emit(
            EVENTS.GAME_ACTION,
            { type: 'vibinit.vote', targetId: target.id } as never,
            () => undefined,
          );
        }
      }
    });
    await new Promise<void>((resolve) =>
      socket.emit(EVENTS.PLAYER_JOIN_ROOM, { code, name }, () => resolve()),
    );
  }

  await sleep(200);
  const started = await new Promise<Result<RoomSnapshot>>((resolve) =>
    host.emit(
      EVENTS.HOST_START_GAME,
      {
        gameModeId: 'vibinit',
        // One round per prompt. The pool is drawn without replacement, so this
        // walks the whole file.
        config: {
          rounds: vi.length,
          introMs: 300,
          cueMs: 300,
          discussMs: 300,
          voteMs: 900,
          revealMs: 300,
          titlesMs: 300,
        },
      },
      resolve,
    ),
  );
  if (!started.ok) throw new Error(`could not start: ${started.error.code}`);

  await sleep(vi.length * 2_200 + 8_000);

  const problems: string[] = [];
  const realSeen = new Set<string>();
  const fakerSeen = new Set<string>();
  let compared = 0;

  for (let round = 0; round < reveals.length; round += 1) {
    const reveal = reveals[round]!;
    realSeen.add(reveal.realPrompt);
    fakerSeen.add(reveal.fakerPrompt);

    const fakerFrame = seen.get(reveal.fakerName)?.[round];
    const sleuthName = names.find((n) => n !== reveal.fakerName)!;
    const sleuthFrame = seen.get(sleuthName)?.[round];
    if (!fakerFrame || !sleuthFrame) continue;
    compared += 1;

    const redact = (f: GameFrame<PhoneView>): string =>
      JSON.stringify({ ...f, view: { ...f.view, prompt: '' } });
    if (redact(fakerFrame) !== redact(sleuthFrame)) {
      problems.push(`round ${round + 1}: frames differ beyond the prompt string`);
    }

    const fv = fakerFrame.view as Extract<PhoneView, { kind: 'vibinit.prompt' }>;
    const sv = sleuthFrame.view as Extract<PhoneView, { kind: 'vibinit.prompt' }>;
    if (fv.prompt !== reveal.fakerPrompt) {
      problems.push(`round ${round + 1}: the Faker was not sent the faker prompt`);
    }
    if (sv.prompt !== reveal.realPrompt) {
      problems.push(`round ${round + 1}: a sleuth was not sent the real prompt`);
    }
    if (fv.prompt === sv.prompt) {
      problems.push(`round ${round + 1}: Faker and sleuth got the same prompt`);
    }
  }

  console.log(`  rounds played: ${reveals.length}`);
  console.log(`  frame pairs compared: ${compared}`);
  console.log(`  distinct real prompts drawn:  ${realSeen.size} of ${vi.length}`);
  console.log(`  distinct faker prompts drawn: ${fakerSeen.size} of ${vi.length}`);
  console.log(
    problems.length === 0
      ? "  PASS  every pair kept the Faker's and a sleuth's frame identical apart from the prompt"
      : `  FAIL  ${problems.length} problems:\n    ${problems.slice(0, 10).join('\n    ')}`,
  );

  host.close();
  const complete = realSeen.size === vi.length;
  if (!complete) console.log('  NOTE  not every prompt was drawn — rerun for full coverage');
  process.exit(problems.length === 0 && complete ? 0 : 1);
}

playEveryPrompt().catch((error) => {
  console.error('content play-through crashed:', error);
  process.exit(1);
});
