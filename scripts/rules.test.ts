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

console.log(`
${passed} passed, ${failed} failed
`);
process.exit(failed === 0 ? 0 : 1);
