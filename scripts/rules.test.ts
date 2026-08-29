/**
 * Rule tests for the pure game logic — pairing, scoring, sampling.
 *
 * These run in-process with no server, because the things they check are
 * arithmetic and combinatorics, not transport. The socket smoke test covers
 * the wiring; this covers the rules the spec is specific about.
 *
 *   npm run test:rules
 */
import {
  buildAssignments,
  poolForRound,
  sharePoints,
} from '../server/src/game/modes/vibelash/index.js';
import { pickFaker } from '../server/src/game/modes/vibinit/faker.js';
import { wasCaught } from '../server/src/game/modes/vibinit/index.js';
import {
  planQuestions,
  validateSubmission,
} from '../server/src/game/modes/trivia/plan.js';
import type { GamePlayer } from '../shared/src/index.js';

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

const players = (n: number): GamePlayer[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player${i + 1}`,
    color: '#FC835E',
    connected: true,
    score: 0,
  }));

/* --------------------------------------------------------------- scoring */

console.log('\nVibelash scoring');

check('round pools double: 800 / 1600 / 3200', [1, 2, 3].map((r) => poolForRound(800, r)).join() === '800,1600,3200');

// The number printed on the mock: a 6-2 split in round 2.
const pool2 = poolForRound(800, 2);
check('round 2 pool is 1600', pool2 === 1600, pool2);
check('6 of 8 votes in round 2 pays exactly 1200', sharePoints(pool2, 6, 8) === 1200, sharePoints(pool2, 6, 8));
check('2 of 8 votes in round 2 pays exactly 400', sharePoints(pool2, 2, 8) === 400, sharePoints(pool2, 2, 8));
check('a matchup never pays out more than its pool', sharePoints(pool2, 6, 8) + sharePoints(pool2, 2, 8) === 1600);

check('zero votes pays nothing', sharePoints(pool2, 0, 0) === 0);
check('a clean sweep takes the whole pool', sharePoints(pool2, 8, 8) === 1600);
// 1/3 of 1600 is 533.33 -> nearest 50 is 550, and 2/3 -> 1050.
check('odd splits round to the nearest 50', sharePoints(pool2, 1, 3) === 550 && sharePoints(pool2, 2, 3) === 1050,
  [sharePoints(pool2, 1, 3), sharePoints(pool2, 2, 3)]);
check('round 3 is decisive: a sweep is worth 3200', sharePoints(poolForRound(800, 3), 4, 4) === 3200);

/* --------------------------------------------------------------- pairing */

console.log('\nVibelash pairing');

const pool = Array.from({ length: 60 }, (_, i) => ({ id: `vl${i}`, text: `prompt ${i}` }));

for (const n of [3, 4, 5, 6, 7, 8, 11, 12]) {
  const state = {
    round: 1,
    rounds: 3,
    pool,
    usedPromptIds: new Set<string>(),
    assignments: [],
    matchups: [],
    matchupIndex: 0,
    extraWriterTurn: 0,
  };
  const roster = players(n);
  const assignments = buildAssignments(state as never, roster);

  const everyPromptHasTwo = assignments.every((a) => a.writers.length === 2);
  const noSelfPair = assignments.every((a) => a.writers[0] !== a.writers[1]);
  const slots = assignments.flatMap((a) => a.writers);
  const everyoneWrites = roster.every((p) => slots.includes(p.id));
  const promptsUnique = new Set(assignments.map((a) => a.promptId)).size === assignments.length;
  const expectedPairs = Math.ceil(n / 2);

  check(
    `${n} players: ${assignments.length} matchups, every prompt has 2 distinct authors`,
    everyPromptHasTwo && noSelfPair && assignments.length === expectedPairs,
    { pairs: assignments.length, expectedPairs, noSelfPair },
  );
  check(`${n} players: everyone gets at least one prompt`, everyoneWrites);
  check(`${n} players: no prompt is reused within the round`, promptsUnique);

  if (n % 2 === 1) {
    const counts = new Map<string, number>();
    for (const id of slots) counts.set(id, (counts.get(id) ?? 0) + 1);
    const doubled = [...counts.values()].filter((c) => c === 2).length;
    check(`${n} players (odd): exactly one player writes twice`, doubled === 1, [...counts]);
  }
}

// The extra writer must rotate, or the same person writes twice every round.
{
  const state = {
    round: 1, rounds: 3, pool, usedPromptIds: new Set<string>(),
    assignments: [], matchups: [], matchupIndex: 0, extraWriterTurn: 0,
  };
  const roster = players(5);
  const doubledEachRound: string[] = [];
  for (let round = 0; round < 5; round += 1) {
    const assignments = buildAssignments(state as never, roster);
    const counts = new Map<string, number>();
    for (const a of assignments) for (const w of a.writers) counts.set(w, (counts.get(w) ?? 0) + 1);
    doubledEachRound.push([...counts.entries()].find(([, c]) => c === 2)?.[0] ?? '?');
  }
  check(
    'the extra writer rotates across rounds',
    new Set(doubledEachRound).size === 5,
    doubledEachRound,
  );
}

/* ---------------------------------------------------------- faker rotation */

console.log('\nVibin’ It faker rotation');

{
  const roster = players(6);
  let previous: string | null = null;
  const picks: string[] = [];
  let repeated = 0;
  for (let round = 0; round < 40; round += 1) {
    const faker = pickFaker(roster, previous);
    picks.push(faker);
    if (faker === previous) repeated += 1;
    previous = faker;
  }
  check('never picks the same Faker twice running (40 rounds)', repeated === 0, repeated);
  check('rotation still reaches every player', new Set(picks).size === 6, new Set(picks).size);
}

{
  // Degenerate case: one player left. Rotation must not deadlock.
  const solo = players(1);
  check('single player: returns that player rather than hanging', pickFaker(solo, 'p1') === 'p1');
}

/* -------------------------------------------------------------- catch rule */

console.log('\nVibin’ It catch rule');

// Only sleuth ballots count — the Faker votes but their own ballot is excluded,
// which is what the mock's "5 OF 7 VOTES FOUND HIM" implies with 8 players.
check('majority: 5 of 7 is caught', wasCaught(5, 7, 'majority'));
check('majority: 3 of 7 is not caught', !wasCaught(3, 7, 'majority'));
check('majority: an exact half is NOT a majority', !wasCaught(3, 6, 'majority'));
check('majority: 4 of 6 is caught', wasCaught(4, 6, 'majority'));
check('unanimous: 6 of 7 is not enough', !wasCaught(6, 7, 'unanimous'));
check('unanimous: 7 of 7 is caught', wasCaught(7, 7, 'unanimous'));
check(
  'nobody voted: the Faker got away',
  !wasCaught(0, 0, 'majority') && !wasCaught(0, 0, 'unanimous'),
);

/* ------------------------------------------------------- trivia question plan */

console.log('\nFriend trivia question plan');

const submissionsFor = (n: number, each = 2) =>
  players(n).flatMap((p) =>
    Array.from({ length: each }, (_, i) => ({
      id: `${p.id}-q${i}`,
      subjectId: p.id,
      question: `q${i} about ${p.name}`,
      truth: 'the true thing',
      lies: ['lie one', 'lie two'] as [string, string],
    })),
  );

{
  const submissions = submissionsFor(6);
  const plan = planQuestions(submissions, 12);
  check('plays every question when under the cap', plan.length === 12, plan.length);
  check('never repeats a question', new Set(plan.map((q) => q.id)).size === plan.length);

  const capped = planQuestions(submissions, 5);
  check('respects a lower cap', capped.length === 5, capped.length);

  const adjacent = plan.filter((q, i) => i > 0 && plan[i - 1]!.subjectId === q.subjectId);
  check('never asks two questions about the same person back to back', adjacent.length === 0, adjacent.length);

  // Under a cap, the slice must not be all one person's questions.
  const subjectsInCap = new Set(capped.map((q) => q.subjectId));
  check('a capped game still covers several people', subjectsInCap.size >= 4, subjectsInCap.size);

  const a = planQuestions(submissions, 6).map((q) => q.id).join();
  const b = planQuestions(submissions, 6).map((q) => q.id).join();
  const c = planQuestions(submissions, 6).map((q) => q.id).join();
  check('samples randomly so a second session plays fresh', !(a === b && b === c));
}

{
  // 12 players × 2 questions = 24 written, but only 12 are played.
  const plan = planQuestions(submissionsFor(12), 12);
  check('a full room is capped at 12 questions', plan.length === 12, plan.length);
  const perSubject = new Map<string, number>();
  for (const q of plan) perSubject.set(q.subjectId, (perSubject.get(q.subjectId) ?? 0) + 1);
  check(
    'with 12 players every person gets exactly one question',
    [...perSubject.values()].every((n) => n === 1) && perSubject.size === 12,
    [...perSubject.values()],
  );
}

{
  // Two subjects is the degenerate case: alternation is forced.
  const plan = planQuestions(submissionsFor(2), 12);
  const adjacent = plan.filter((q, i) => i > 0 && plan[i - 1]!.subjectId === q.subjectId);
  check('two subjects alternate cleanly', plan.length === 4 && adjacent.length === 0, {
    length: plan.length,
    adjacent: adjacent.length,
  });
}

/* --------------------------------------------------- trivia submission rules */

console.log('\nFriend trivia submission validation');

const ok = (over: Partial<{ question: string; truth: string; lies: [string, string] }> = {}) => ({
  question: 'What did I do?',
  truth: 'Set a tent on fire',
  lies: ['Drove home at 2am', 'Befriended a raccoon'] as [string, string],
  ...over,
});

check('a complete submission passes', validateSubmission(ok()) === null);
check('an empty question is rejected', validateSubmission(ok({ question: '  ' })) !== null);
check('a missing truth is rejected', validateSubmission(ok({ truth: '' })) !== null);
check(
  'a missing lie is rejected',
  validateSubmission(ok({ lies: ['Drove home', ''] })) !== null,
);
check(
  'a lie that duplicates the truth is rejected',
  validateSubmission(ok({ lies: ['Set a tent on fire', 'Other'] })) !== null,
);
check(
  'duplicate detection ignores case and padding',
  validateSubmission(ok({ lies: ['  set A TENT on fire ', 'Other'] })) !== null,
);
check(
  'two identical lies are rejected',
  validateSubmission(ok({ lies: ['Same thing', 'same thing'] })) !== null,
);

console.log(`
${passed} passed, ${failed} failed
`);
process.exit(failed === 0 ? 0 : 1);
