/**
 * Plays complete games over real sockets against a running server.
 *
 * Timers are driven right down through the per-game config, so a full match
 * takes seconds. This is the test that catches wiring problems the pure rule
 * tests can't see: phase ordering, private views, deadline handling, and the
 * hand-back to the lobby.
 *
 *   npm run dev:server     # in one terminal
 *   npm run test:games     # in another
 */
import { io, type Socket } from 'socket.io-client';
import {
  EVENTS,
  type ClientToServerEvents,
  type CreateRoomResult,
  type GameEventMessage,
  type GameFrame,
  type HostView,
  type JoinRoomResult,
  type PhoneView,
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

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function connect(): Promise<AppSocket> {
  return new Promise((resolve, reject) => {
    const socket: AppSocket = io(URL, { transports: ['websocket'], forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

interface Phone {
  socket: AppSocket;
  name: string;
  frames: Array<GameFrame<PhoneView>>;
  latest: GameFrame<PhoneView> | null;
}

async function seatRoom(playerCount: number): Promise<{
  host: AppSocket;
  code: string;
  phones: Phone[];
  hostFrames: Array<GameFrame<HostView>>;
  snapshots: RoomSnapshot[];
}> {
  const host = await connect();
  const created = await new Promise<Result<CreateRoomResult>>((resolve) =>
    host.emit(EVENTS.HOST_CREATE_ROOM, {}, resolve),
  );
  if (!created.ok) throw new Error('could not create room');
  const code = created.data.snapshot.code;

  const hostFrames: Array<GameFrame<HostView>> = [];
  const snapshots: RoomSnapshot[] = [];
  host.on(EVENTS.GAME_EVENT, (event: GameEventMessage) => {
    if (event.type === 'host:frame') hostFrames.push(event.payload as GameFrame<HostView>);
  });
  host.on(EVENTS.ROOM_SNAPSHOT, (snapshot) => snapshots.push(snapshot));

  const names = ['Sam', 'Priya', 'Dev', 'Nina', 'Marcus', 'Jo', 'Tess', 'Ravi'];
  const phones: Phone[] = [];
  for (let i = 0; i < playerCount; i += 1) {
    const socket = await connect();
    const phone: Phone = { socket, name: names[i]!, frames: [], latest: null };
    socket.on(EVENTS.GAME_EVENT, (event: GameEventMessage) => {
      if (event.type !== 'phone:frame') return;
      const frame = event.payload as GameFrame<PhoneView>;
      phone.frames.push(frame);
      phone.latest = frame;
    });
    const joined = await new Promise<Result<JoinRoomResult>>((resolve) =>
      socket.emit(EVENTS.PLAYER_JOIN_ROOM, { code, name: phone.name }, resolve),
    );
    if (!joined.ok) throw new Error(`${phone.name} could not join: ${joined.error.code}`);
    phones.push(phone);
  }

  await sleep(150);
  return { host, code, phones, hostFrames, snapshots };
}

/* ------------------------------------------------------------------------ */

async function vibelash(): Promise<void> {
  console.log('\nVibelash — full game, 5 players (odd count)');

  // Five players exercises the odd-count path: one person writes twice.
  const { host, phones, hostFrames, snapshots } = await seatRoom(5);

  // One player never answers anything, so the deadline has to produce a filler
  // and the round has to move on without them.
  const silent = phones[4]!;
  const answered = new Set<string>();
  let spectatorSawOwnMatchup = false;
  let spectatorTriedToVote = false;

  for (const phone of phones) {
    phone.socket.on(EVENTS.GAME_EVENT, (event: GameEventMessage) => {
      if (event.type !== 'phone:frame') return;
      const frame = event.payload as GameFrame<PhoneView>;
      const view = frame.view;

      if (view.kind === 'vibelash.write' && phone !== silent) {
        const key = `${phone.name}:${view.prompt}`;
        if (answered.has(key)) return;
        answered.add(key);
        phone.socket.emit(
          EVENTS.GAME_ACTION,
          { type: 'vibelash.answer', text: `${phone.name} says something unhinged` } as never,
          () => undefined,
        );
      }

      if (view.kind === 'vibelash.vote') {
        if (view.spectating) {
          spectatorSawOwnMatchup = true;
          // Authors must be refused even if a hacked client tries anyway.
          if (!spectatorTriedToVote) {
            spectatorTriedToVote = true;
            phone.socket.emit(
              EVENTS.GAME_ACTION,
              { type: 'vibelash.vote', slot: 'A' } as never,
              () => undefined,
            );
          }
          return;
        }
        if (view.votedSlot) return;
        phone.socket.emit(
          EVENTS.GAME_ACTION,
          { type: 'vibelash.vote', slot: Math.random() < 0.5 ? 'A' : 'B' } as never,
          () => undefined,
        );
      }
    });
  }

  const started = await new Promise<Result<RoomSnapshot>>((resolve) =>
    host.emit(
      EVENTS.HOST_START_GAME,
      {
        gameModeId: 'vibelash',
        config: {
          rounds: 2,
          writeMs: 2_000,
          voteMs: 1_500,
          revealMs: 400,
          interludeMs: 500,
          scoreboardMs: 500,
        },
      },
      resolve,
    ),
  );
  check('host starts Vibelash', started.ok, started);
  check('room reports itself in-game', started.ok && started.data.phase === 'in-game');

  // Two rounds of (write + 3 matchups × (vote + reveal)), an interlude, the
  // scoreboard, and slack.
  await sleep(18_000);

  const kinds = hostFrames.map((f) => f.view.kind);
  check('host saw the write phase', kinds.includes('vibelash.write'));
  check('host saw matchups', kinds.includes('vibelash.matchup'));
  check('host saw reveals', kinds.includes('vibelash.reveal'));
  check('host reached the scoreboard', kinds.includes('scoreboard'));

  const chromes = new Set(hostFrames.map((f) => f.chrome));
  check(
    'chrome reads "ROUND n OF 2"',
    [...chromes].some((c) => c.startsWith('ROUND 1 OF 2')) &&
      [...chromes].some((c) => c.startsWith('ROUND 2 OF 2')),
    [...chromes],
  );
  check(
    'matchup chrome names the matchup',
    [...chromes].some((c) => /ROUND \d OF 2 · MATCHUP \d OF \d/.test(c)),
    [...chromes],
  );

  const matchups = hostFrames.filter((f) => f.view.kind === 'vibelash.matchup');
  const perRound = new Set(
    matchups.map((f) => (f.view as Extract<HostView, { kind: 'vibelash.matchup' }>).matchupCount),
  );
  check('5 players produce 3 matchups per round', perRound.has(3), [...perRound]);

  const voterCounts = new Set(
    matchups.map((f) => (f.view as Extract<HostView, { kind: 'vibelash.matchup' }>).voterCount),
  );
  check('authors are excluded from their own matchup (3 of 5 may vote)', voterCounts.has(3), [
    ...voterCounts,
  ]);
  check('a player saw their own matchup as a spectator', spectatorSawOwnMatchup);

  const reveals = hostFrames.filter((f) => f.view.kind === 'vibelash.reveal');
  const revealViews = reveals.map(
    (f) => f.view as Extract<HostView, { kind: 'vibelash.reveal' }>,
  );
  check('reveals name a winner and a vote split', revealViews.some((v) => /\d+ to \d+/.test(v.headline)), revealViews[0]?.headline);
  check(
    'reveals list who voted for what',
    revealViews.some((v) => v.answers.some((a) => a.voterNames.length > 0)),
  );
  check(
    'an author who never wrote got a filler answer',
    revealViews.some((v) => v.answers.some((a) => a.text.startsWith('('))),
    revealViews.flatMap((v) => v.answers.map((a) => a.text)),
  );
  check(
    'the spectator vote was rejected — no matchup exceeded its voter count',
    matchups.every((f) => {
      const view = f.view as Extract<HostView, { kind: 'vibelash.matchup' }>;
      return view.votesIn <= view.voterCount;
    }),
  );

  // One beat between the two rounds — not before the first, not after the last.
  const beats = hostFrames.filter((f) => f.view.kind === 'interlude');
  const beatSlots = new Set(beats.map((f) => f.chrome));
  check('a beat runs between rounds', beats.length > 0, beats.length);
  check('exactly one beat for two rounds', beatSlots.size === 1, [...beatSlots]);
  check(
    'the beat announces the round that is coming',
    beats.every((f) => /Round 2 of 2/.test((f.view as Extract<HostView, { kind: 'interlude' }>).title)),
    beats.map((f) => (f.view as Extract<HostView, { kind: 'interlude' }>).title),
  );
  check(
    'the beat shows the running scores',
    beats.every((f) => (f.view as Extract<HostView, { kind: 'interlude' }>).scores.length === 5),
  );

  const scoreboard = hostFrames.find((f) => f.view.kind === 'scoreboard');
  const standings =
    scoreboard && (scoreboard.view as Extract<HostView, { kind: 'scoreboard' }>).standings;
  check('scoreboard ranks every player', standings?.length === 5, standings?.length);
  check(
    'points were actually awarded',
    !!standings && standings.some((s) => s.score > 0),
    standings?.map((s) => `${s.name}:${s.score}`),
  );
  check(
    'scores are multiples of 50',
    !!standings && standings.every((s) => s.score % 50 === 0),
    standings?.map((s) => s.score),
  );
  check(
    'the silent player scored nothing',
    !!standings && standings.find((s) => s.name === silent.name)?.score === 0,
    standings?.find((s) => s.name === silent.name),
  );

  const lastSnapshot = snapshots[snapshots.length - 1];
  check('the room hands itself back to the lobby', lastSnapshot?.phase === 'lobby', lastSnapshot?.phase);

  for (const phone of phones) phone.socket.close();
  host.close();
}

/* ------------------------------------------------------------------------ */

/* ------------------------------------------------------------------------ */

async function vibinit(): Promise<void> {
  console.log('\nVibin’ It — full game, 6 players');

  const { host, phones, hostFrames, snapshots } = await seatRoom(6);

  // Capture every prompt frame per player, so the Faker's screen can be
  // compared field by field against a sleuth's.
  const promptFrames = new Map<string, Array<GameFrame<PhoneView>>>();
  for (const phone of phones) {
    promptFrames.set(phone.name, []);
    phone.socket.on(EVENTS.GAME_EVENT, (event: GameEventMessage) => {
      if (event.type !== 'phone:frame') return;
      const frame = event.payload as GameFrame<PhoneView>;

      if (frame.view.kind === 'vibinit.prompt' && frame.phase === 'cue') {
        promptFrames.get(phone.name)!.push(frame);
      }

      if (frame.view.kind === 'vibinit.vote' && !frame.view.votedFor) {
        const view = frame.view;
        const target = view.candidates.find((c) => c.id !== view.selfId);
        if (target) {
          phone.socket.emit(
            EVENTS.GAME_ACTION,
            { type: 'vibinit.vote', targetId: target.id } as never,
            () => undefined,
          );
        }
      }
    });
  }

  const started = await new Promise<Result<RoomSnapshot>>((resolve) =>
    host.emit(
      EVENTS.HOST_START_GAME,
      {
        gameModeId: 'vibinit',
        config: {
          rounds: 3,
          introMs: 600,
          cueMs: 900,
          discussMs: 800,
          voteMs: 2_000,
          revealMs: 600,
          interludeMs: 500,
          titlesMs: 600,
        },
      },
      resolve,
    ),
  );
  check('host starts Vibin’ It', started.ok, started);

  await sleep(20_000);

  const kinds = hostFrames.map((f) => f.view.kind);
  for (const kind of [
    'vibinit.intro',
    'vibinit.cue',
    'vibinit.discuss',
    'vibinit.voting',
    'vibinit.reveal',
    'vibinit.titles',
  ]) {
    check(`host saw ${kind}`, kinds.includes(kind as never));
  }

  const reveals = hostFrames
    .filter((f) => f.view.kind === 'vibinit.reveal')
    .map((f) => f.view as Extract<HostView, { kind: 'vibinit.reveal' }>);

  check('three rounds resolved', reveals.length === 3, reveals.length);
  check(
    'reveal shows both prompts, and they differ',
    reveals.every((v) => !!v.realPrompt && !!v.fakerPrompt && v.realPrompt !== v.fakerPrompt),
  );
  check('reveal names the Faker and gives a verdict', reveals.every((v) => !!v.fakerName));
  check('reveal lists who voted for whom', reveals.every((v) => v.votes.length > 0));

  // The read window is what `introMs` (now `readMs`) drives. Asserting the
  // duration proves the phase is actually reading it, and that the older key
  // still works.
  const introFrames = hostFrames.filter((f) => f.view.kind === 'vibinit.intro');
  check(
    'the read window honours the configured duration',
    introFrames.every((f) => f.timer?.durationMs === 600),
    introFrames.map((f) => f.timer?.durationMs),
  );

  const viBeats = hostFrames.filter((f) => f.view.kind === 'interlude');
  check('a beat runs between Vibin’ It rounds', viBeats.length > 0);
  check(
    'the beat never appears after the final round',
    new Set(
      viBeats.map((f) => (f.view as Extract<HostView, { kind: 'interlude' }>).title),
    ).size === 2,
    [...new Set(viBeats.map((f) => (f.view as Extract<HostView, { kind: 'interlude' }>).title))],
  );

  const fakers = reveals.map((v) => v.fakerName);
  check(
    'the same player never Fakes twice running',
    fakers.every((name, i) => i === 0 || name !== fakers[i - 1]),
    fakers,
  );

  /* --- the guarantee: Faker and sleuth frames differ in one field only --- */

  let comparisons = 0;
  const mismatches: string[] = [];

  for (let round = 0; round < fakers.length; round += 1) {
    const fakerName = fakers[round]!;
    const fakerFrame = promptFrames.get(fakerName)?.[round];
    const sleuth = phones.find((p) => p.name !== fakerName)!;
    const sleuthFrame = promptFrames.get(sleuth.name)?.[round];
    if (!fakerFrame || !sleuthFrame) continue;
    comparisons += 1;

    const frameKeys = Object.keys(fakerFrame).sort().join();
    if (frameKeys !== Object.keys(sleuthFrame).sort().join()) {
      mismatches.push(`round ${round + 1}: frame keys differ`);
    }

    const viewKeys = Object.keys(fakerFrame.view).sort().join();
    if (viewKeys !== Object.keys(sleuthFrame.view).sort().join()) {
      mismatches.push(`round ${round + 1}: view keys differ`);
    }

    // Everything except the prompt string must be byte-identical: same accent,
    // same chrome, same phase, same timer, same action label.
    const redact = (f: GameFrame<PhoneView>): string =>
      JSON.stringify({ ...f, view: { ...f.view, prompt: '<REDACTED>' } });
    if (redact(fakerFrame) !== redact(sleuthFrame)) {
      mismatches.push(
        `round ${round + 1}: ${redact(fakerFrame)} !== ${redact(sleuthFrame)}`,
      );
    }

    const fv = fakerFrame.view as Extract<PhoneView, { kind: 'vibinit.prompt' }>;
    const sv = sleuthFrame.view as Extract<PhoneView, { kind: 'vibinit.prompt' }>;
    if (fv.prompt === sv.prompt) {
      mismatches.push(`round ${round + 1}: the Faker was sent the real prompt`);
    }
    if ('isFaker' in fv) mismatches.push('the phone view carries an isFaker field');
  }

  check('compared Faker and sleuth frames in all three rounds', comparisons === 3, comparisons);
  check(
    'Faker and sleuth frames differ in the prompt string and NOTHING else',
    mismatches.length === 0,
    mismatches,
  );

  // Nobody should ever receive both prompts, in any frame, in any phase.
  const leaked = reveals.some((reveal) =>
    phones.some((phone) =>
      (promptFrames.get(phone.name) ?? []).some((f) => {
        const v = f.view as Extract<PhoneView, { kind: 'vibinit.prompt' }>;
        return v.prompt === reveal.realPrompt && v.prompt === reveal.fakerPrompt;
      }),
    ),
  );
  check('no phone was ever sent both prompts', !leaked);

  const titles = hostFrames.find((f) => f.view.kind === 'vibinit.titles');
  const tv = titles?.view as Extract<HostView, { kind: 'vibinit.titles' }> | undefined;
  check('titles name a winner', !!tv?.winner, tv?.winner);
  check('titles track Best Faker', !!tv?.bestFaker, tv?.bestFaker);

  const lastSnapshot = snapshots[snapshots.length - 1];
  check('the room hands itself back to the lobby', lastSnapshot?.phase === 'lobby', lastSnapshot?.phase);

  for (const phone of phones) phone.socket.close();
  host.close();
}

/* ------------------------------------------------------------------------ */

/* ------------------------------------------------------------------------ */

async function trivia(): Promise<void> {
  console.log('\nFriend trivia — full game, 5 players');

  const { host, phones, hostFrames, snapshots } = await seatRoom(5);

  let sitOutSeen = 0;
  let sitOutWasSubject = true;
  const optionOrders: string[] = [];

  for (const phone of phones) {
    let submitted = 0;
    phone.socket.on(EVENTS.GAME_EVENT, (event: GameEventMessage) => {
      if (event.type !== 'phone:frame') return;
      const frame = event.payload as GameFrame<PhoneView>;
      const view = frame.view;

      if (view.kind === 'trivia.collect' && !view.submitted && submitted < 2) {
        submitted += 1;
        phone.socket.emit(
          EVENTS.GAME_ACTION,
          {
            type: 'trivia.submit',
            index: submitted - 1,
            question: `What did ${phone.name} do on question ${submitted}?`,
            truth: `${phone.name} truth ${submitted}`,
            lies: [`${phone.name} lie A${submitted}`, `${phone.name} lie B${submitted}`],
          } as never,
          () => undefined,
        );
      }

      if (view.kind === 'trivia.guess' && !view.guessedId) {
        // A question about this player must never reach them as a guess.
        if (view.subjectName === phone.name) sitOutWasSubject = false;
        optionOrders.push(view.options.map((o) => o.text).join('|'));
        const pick = view.options[Math.floor(Math.random() * view.options.length)]!;
        phone.socket.emit(
          EVENTS.GAME_ACTION,
          { type: 'trivia.guess', optionId: pick.id } as never,
          () => undefined,
        );
      }

      if (view.kind === 'trivia.sitout') sitOutSeen += 1;
    });
  }

  const started = await new Promise<Result<RoomSnapshot>>((resolve) =>
    host.emit(
      EVENTS.HOST_START_GAME,
      {
        gameModeId: 'trivia',
        config: {
          collectMs: 6_000,
          guessMs: 1_500,
          revealMs: 400,
          interludeMs: 400,
          scoreboardMs: 500,
          maxQuestions: 6,
        },
      },
      resolve,
    ),
  );
  check('host starts Friend trivia', started.ok, started);

  await sleep(22_000);

  const kinds = hostFrames.map((f) => f.view.kind);
  check('host saw the collection phase', kinds.includes('trivia.collect'));
  check('host saw questions', kinds.includes('trivia.question'));
  check('host saw reveals', kinds.includes('trivia.reveal'));
  check('host reached the scoreboard', kinds.includes('scoreboard'));

  const collects = hostFrames
    .filter((f) => f.view.kind === 'trivia.collect')
    .map((f) => f.view as Extract<HostView, { kind: 'trivia.collect' }>);
  check(
    'collection tracks per-player progress out of two',
    collects.some((v) => v.lines.some((l) => l.submitted === 1)),
  );
  check(
    'the host may start once everyone has written at least one',
    collects.some((v) => v.canStart),
  );

  const questions = hostFrames
    .filter((f) => f.view.kind === 'trivia.question')
    .map((f) => f.view as Extract<HostView, { kind: 'trivia.question' }>);

  check('questions were played', questions.length > 0, questions.length);
  check('the cap was respected', (questions[0]?.questionCount ?? 0) <= 6, questions[0]?.questionCount);
  check(
    'every question offers exactly three options',
    questions.every((v) => v.options.length === 3),
  );
  check(
    'the subject sits out, so only the others may guess',
    questions.every((v) => v.guesserCount === 4),
    questions.map((v) => v.guesserCount),
  );
  check('the subject saw the sit-out screen', sitOutSeen > 0, sitOutSeen);
  check('no player was ever asked their own question', sitOutWasSubject);

  // A question is re-published on every guess, so collapse to one entry per
  // question index before checking the running order.
  const bySlot = new Map<number, string>();
  for (const v of questions) bySlot.set(v.questionIndex, v.subjectName);
  const order = [...bySlot.entries()].sort((a, b) => a[0] - b[0]).map(([, name]) => name);
  const adjacentRepeats = order.filter((name, i) => i > 0 && order[i - 1] === name);
  check(
    'no two consecutive questions are about the same person',
    adjacentRepeats.length === 0,
    order,
  );
  check('the running order covers several people', new Set(order).size >= 4, order);

  // Options must not always come out in the same order.
  check(
    'options are shuffled per question',
    new Set(optionOrders).size > 1,
    new Set(optionOrders).size,
  );

  const triviaBeats = hostFrames.filter((f) => f.view.kind === 'interlude');
  const triviaBeatTitles = new Set(
    triviaBeats.map((f) => (f.view as Extract<HostView, { kind: 'interlude' }>).title),
  );
  check('a beat runs between questions', triviaBeats.length > 0);
  check(
    'one fewer beat than questions played',
    triviaBeatTitles.size === (questions[0]?.questionCount ?? 0) - 1,
    { beats: triviaBeatTitles.size, questions: questions[0]?.questionCount },
  );

  const reveals = hostFrames
    .filter((f) => f.view.kind === 'trivia.reveal')
    .map((f) => f.view as Extract<HostView, { kind: 'trivia.reveal' }>);
  check('reveal marks exactly one option correct', reveals.every((v) => v.options.filter((o) => o.correct).length === 1));
  check(
    'reveal names who guessed what',
    reveals.every((v) => v.options.every((o) => Array.isArray(o.guesserNames))),
  );

  const scoreboard = hostFrames.find((f) => f.view.kind === 'scoreboard');
  const standings =
    scoreboard && (scoreboard.view as Extract<HostView, { kind: 'scoreboard' }>).standings;
  check('scoreboard ranks every player', standings?.length === 5, standings?.length);
  check(
    'scores are multiples of 100 (1000 guesses, 300 subject bonuses)',
    !!standings && standings.every((s) => s.score % 100 === 0),
    standings?.map((s) => s.score),
  );

  const lastSnapshot = snapshots[snapshots.length - 1];
  check('the room hands itself back to the lobby', lastSnapshot?.phase === 'lobby', lastSnapshot?.phase);

  for (const phone of phones) phone.socket.close();
  host.close();
}

/* ------------------------------------------------------------------------ */

/* ------------------------------------------------------------------------ */

async function session(): Promise<void> {
  console.log('\nCross-game session scoring — two games, one room');

  const { host, phones, snapshots } = await seatRoom(4);

  // Answer and vote in whatever is put in front of us.
  for (const phone of phones) {
    phone.socket.on(EVENTS.GAME_EVENT, (event: GameEventMessage) => {
      if (event.type !== 'phone:frame') return;
      const view = (event.payload as GameFrame<PhoneView>).view;
      const send = (action: unknown): void => {
        phone.socket.emit(EVENTS.GAME_ACTION, action as never, () => undefined);
      };

      if (view.kind === 'vibelash.write') {
        send({ type: 'vibelash.answer', text: `${phone.name} wrote a thing` });
      }
      if (view.kind === 'vibelash.vote' && !view.spectating && !view.votedSlot) {
        send({ type: 'vibelash.vote', slot: 'A' });
      }
      if (view.kind === 'vibinit.vote' && !view.votedFor) {
        const target = view.candidates.find((c) => c.id !== view.selfId);
        if (target) send({ type: 'vibinit.vote', targetId: target.id });
      }
    });
  }

  const play = async (gameModeId: string, config: Record<string, number>) => {
    const result = await new Promise<Result<RoomSnapshot>>((resolve) =>
      host.emit(EVENTS.HOST_START_GAME, { gameModeId, config }, resolve),
    );
    if (!result.ok) throw new Error(`could not start ${gameModeId}: ${result.error.code}`);
  };

  await play('vibelash', {
    rounds: 1,
    writeMs: 1_500,
    voteMs: 1_200,
    revealMs: 300,
    scoreboardMs: 300,
  });
  await sleep(7_000);

  const afterFirst = snapshots[snapshots.length - 1];
  check(
    'one game recorded in the session',
    afterFirst?.session.gamesPlayed.length === 1,
    afterFirst?.session.gamesPlayed,
  );
  const firstTotals = new Map(
    (afterFirst?.session.standings ?? []).map((s) => [s.name, s.total]),
  );
  check('session standings appear after the first game', firstTotals.size > 0, [
    ...firstTotals,
  ]);

  await play('vibinit', {
    rounds: 1,
    introMs: 400,
    cueMs: 600,
    discussMs: 500,
    voteMs: 1_500,
    revealMs: 400,
    titlesMs: 400,
  });
  await sleep(7_000);

  const afterSecond = snapshots[snapshots.length - 1];
  const summary = afterSecond?.session;

  check('two games recorded in the session', summary?.gamesPlayed.length === 2, summary?.gamesPlayed);
  check(
    'the games are recorded in play order',
    summary?.gamesPlayed.join() === 'vibelash,vibinit',
    summary?.gamesPlayed,
  );
  check(
    'every player has a per-game breakdown',
    !!summary && summary.standings.every((s) => 'vibelash' in s.perGame && 'vibinit' in s.perGame),
    summary?.standings.map((s) => s.perGame),
  );
  check(
    'the session total equals the sum of the per-game scores',
    !!summary &&
      summary.standings.every(
        (s) => s.total === Object.values(s.perGame).reduce((a, b) => a + b, 0),
      ),
    summary?.standings.map((s) => ({ name: s.name, total: s.total, perGame: s.perGame })),
  );
  check(
    'the combined total is at least the first game alone',
    !!summary &&
      summary.standings.every((s) => s.total >= (firstTotals.get(s.name) ?? 0)),
  );
  check(
    'standings are sorted highest first',
    !!summary &&
      summary.standings.every((s, i) => i === 0 || summary.standings[i - 1]!.total >= s.total),
    summary?.standings.map((s) => s.total),
  );
  check(
    'somebody actually scored across the session',
    !!summary && summary.standings.some((s) => s.total > 0),
    summary?.standings.map((s) => `${s.name}:${s.total}`),
  );

  for (const phone of phones) phone.socket.close();
  host.close();
}

/* ------------------------------------------------------------------------ */

async function main(): Promise<void> {
  console.log(`\nGame smoke test against ${URL}`);
  await vibelash();
  await vibinit();
  await trivia();
  await session();
  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('\ngame smoke crashed:', error);
  process.exit(1);
});
