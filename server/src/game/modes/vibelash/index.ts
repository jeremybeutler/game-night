import type {
  GamePlayer,
  HostView,
  PhoneView,
  PlayerId,
  VibelashAnswerView,
} from '@gn/shared';
import { defineGameMode, type ModeContext } from '../../GameMode.js';
import { roundPoints } from '../../engine/ScoreBook.js';
import { sample, shuffle } from '../../engine/random.js';
import { interludePhase } from '../../engine/interlude.js';
import { loadVibelashPrompts, type VibelashPrompt } from '../../content.js';

/* -------------------------------------------------------------- constants */

const ANSWER_MAX_LENGTH = 80;

const DEFAULTS = {
  rounds: 3,
  /** Point pool for round 1; doubles every round after. */
  basePool: 800,
  writeMs: 60_000,
  voteMs: 20_000,
  revealMs: 6_000,
  scoreboardMs: 10_000,
};

/** Shown in place of a missed answer. Never scores, whatever the vote. */
const FILLERS = [
  '(ran out of time)',
  '(phone died, probably)',
  '(said nothing at all)',
  '(left us hanging)',
];

/* ------------------------------------------------------------------ state */

interface Entry {
  playerId: PlayerId;
  text: string;
  /** True when the deadline wrote this instead of the player. */
  filler: boolean;
}

interface Matchup {
  promptId: string;
  prompt: string;
  entries: [Entry, Entry];
  /** voterId -> 0 | 1 (index into entries). */
  votes: Map<PlayerId, 0 | 1>;
  points: [number, number];
}

interface Assignment {
  promptId: string;
  prompt: string;
  writers: [PlayerId, PlayerId];
  answers: Map<PlayerId, string>;
}

interface VibelashState {
  round: number;
  rounds: number;
  pool: VibelashPrompt[];
  usedPromptIds: Set<string>;
  assignments: Assignment[];
  matchups: Matchup[];
  matchupIndex: number;
  /** Rotates who writes the extra answer when the player count is odd. */
  extraWriterTurn: number;
}

const num = (config: Record<string, unknown>, key: keyof typeof DEFAULTS): number => {
  const raw = config[key];
  return typeof raw === 'number' && raw > 0 ? raw : DEFAULTS[key];
};

/* ---------------------------------------------------------------- pairing */

/**
 * Assign every player a prompt, with each prompt going to exactly two players.
 *
 * N players produce N answers, so N/2 prompts pair up cleanly when N is even.
 * When N is odd one player writes twice — the alternative would be benching
 * somebody, which is worse at a party — and who that is rotates each round so
 * the extra work is shared. Every prompt still has exactly two distinct
 * authors, which is what makes the head-to-head work.
 *
 * At the 3-player minimum this yields 2 matchups with 1 eligible voter each,
 * which is thin but correct and does not stall.
 */
export function buildAssignments(
  state: VibelashState,
  players: GamePlayer[],
): Assignment[] {
  const ids = players.map((p) => p.id);
  const slots: PlayerId[] = [...ids];

  if (slots.length % 2 === 1) {
    const extra = ids[state.extraWriterTurn % ids.length]!;
    slots.push(extra);
    state.extraWriterTurn += 1;
  }

  let ordered = shuffle(slots);

  // Repair any pair that drew the same player twice (only possible for the
  // doubled writer) by swapping one of its slots with a neighbouring pair.
  for (let i = 0; i < ordered.length; i += 2) {
    if (ordered[i] !== ordered[i + 1]) continue;
    const partner = i + 2 < ordered.length ? i + 2 : i - 2;
    if (partner < 0 || partner >= ordered.length) {
      // Fewer than two pairs and both slots are the same player: impossible
      // above the 3-player minimum, but bail rather than loop forever.
      break;
    }
    [ordered[i + 1], ordered[partner]] = [ordered[partner]!, ordered[i + 1]!];
  }

  const pairCount = Math.floor(ordered.length / 2);
  const unused = state.pool.filter((p) => !state.usedPromptIds.has(p.id));
  // Recycle once the pool is exhausted rather than running out mid-game.
  const chosen = sample(unused.length >= pairCount ? unused : state.pool, pairCount);

  return chosen.map((prompt, i) => {
    state.usedPromptIds.add(prompt.id);
    return {
      promptId: prompt.id,
      prompt: prompt.text,
      writers: [ordered[i * 2]!, ordered[i * 2 + 1]!] as [PlayerId, PlayerId],
      answers: new Map<PlayerId, string>(),
    };
  });
}

/** The assignment this player still owes an answer for, if any. */
function pendingFor(state: VibelashState, playerId: PlayerId): Assignment | undefined {
  return state.assignments.find(
    (a) => a.writers.includes(playerId) && !a.answers.has(playerId),
  );
}

function outstandingWriters(state: VibelashState, ctx: ModeContext): GamePlayer[] {
  const waiting = new Set<PlayerId>();
  for (const assignment of state.assignments) {
    for (const writer of assignment.writers) {
      if (!assignment.answers.has(writer)) waiting.add(writer);
    }
  }
  // Only chase players who could actually answer.
  return ctx.connected.filter((p) => waiting.has(p.id));
}

/* --------------------------------------------------------------- matchups */

function buildMatchups(state: VibelashState): Matchup[] {
  let filler = 0;
  return state.assignments.map((assignment) => {
    const entries = assignment.writers.map((writer) => {
      const text = assignment.answers.get(writer);
      if (text !== undefined) return { playerId: writer, text, filler: false };
      // Deadline passed with nothing written: the round moves on regardless.
      const chosen = FILLERS[filler % FILLERS.length]!;
      filler += 1;
      return { playerId: writer, text: chosen, filler: true };
    }) as [Entry, Entry];

    return {
      promptId: assignment.promptId,
      prompt: assignment.prompt,
      entries,
      votes: new Map<PlayerId, 0 | 1>(),
      points: [0, 0] as [number, number],
    };
  });
}

/** Everyone who may vote on this matchup: connected, and not one of its authors. */
function eligibleVoters(ctx: ModeContext, matchup: Matchup): GamePlayer[] {
  const authors = new Set(matchup.entries.map((e) => e.playerId));
  return ctx.connected.filter((p) => !authors.has(p.id));
}

/** Votes for [A, B]. */
function tallyVotes(matchup: Matchup): [number, number] {
  const tally: [number, number] = [0, 0];
  for (const slot of matchup.votes.values()) {
    if (slot === 0) tally[0] += 1;
    else tally[1] += 1;
  }
  return tally;
}

/**
 * Award the matchup.
 *
 * Pool doubles each round (800 / 1600 / 3200) so the last round can overturn
 * the board. Each answer takes the pool in proportion to its share of the
 * votes, rounded to the nearest 50 — a 6-2 split in round 2 is 1600 × 0.75 =
 * 1200 and 1600 × 0.25 = 400, which are the numbers on the mock.
 */
export function poolForRound(basePool: number, round: number): number {
  return basePool * 2 ** (round - 1);
}

/** An answer's cut of the pool: its share of the votes, rounded to 50. */
export function sharePoints(pool: number, votes: number, total: number): number {
  if (total === 0) return 0;
  return roundPoints(pool * (votes / total));
}

function scoreMatchup(
  ctx: ModeContext,
  state: VibelashState,
  matchup: Matchup,
): void {
  const pool = poolForRound(num(ctx.config, 'basePool'), state.round);
  const tally = tallyVotes(matchup);
  const total = tally[0] + tally[1];

  matchup.entries.forEach((entry, i) => {
    // A filler answer can still attract votes; it just never pays.
    const votes = i === 0 ? tally[0] : tally[1];
    const points = entry.filler ? 0 : sharePoints(pool, votes, total);
    matchup.points[i] = points;
    ctx.scores.award(entry.playerId, points);
  });
}

function answerViews(ctx: ModeContext, matchup: Matchup): VibelashAnswerView[] {
  const tally = tallyVotes(matchup);
  const total = tally[0] + tally[1];

  return matchup.entries.map((entry, i) => {
    const author = ctx.player(entry.playerId);
    const voterNames = [...matchup.votes.entries()]
      .filter(([, slot]) => slot === i)
      .map(([voterId]) => ctx.player(voterId)?.name ?? '—');

    return {
      slot: i === 0 ? 'A' : 'B',
      text: entry.text,
      authorName: author?.name ?? 'Someone',
      authorColor: author?.color ?? '#8A97AB',
      votes: i === 0 ? tally[0] : tally[1],
      share: total === 0 ? 0 : (i === 0 ? tally[0] : tally[1]) / total,
      points: matchup.points[i]!,
      voterNames,
    } satisfies VibelashAnswerView;
  });
}

/* ------------------------------------------------------------------- mode */

export const vibelash = defineGameMode<VibelashState>({
  id: 'vibelash',
  name: 'Vibelash',
  accent: '#FC835E',
  minPlayers: 3,
  maxPlayers: 12,
  initialPhase: 'write',

  createState(ctx) {
    return {
      round: 1,
      rounds: num(ctx.config, 'rounds'),
      pool: loadVibelashPrompts(),
      usedPromptIds: new Set<string>(),
      assignments: [],
      matchups: [],
      matchupIndex: 0,
      extraWriterTurn: 0,
    };
  },

  chrome(_ctx, state, phaseId) {
    const round = `ROUND ${state.round} OF ${state.rounds}`;
    if (phaseId === 'vote') {
      return `${round} · MATCHUP ${state.matchupIndex + 1} OF ${state.matchups.length}`;
    }
    if (phaseId === 'reveal') return `${round} · RESULT`;
    // During the beat the header names the round that is coming, so it does
    // not argue with the headline underneath it.
    if (phaseId === 'interlude') return `ROUND ${state.round + 1} OF ${state.rounds} NEXT`;
    if (phaseId === 'scoreboard') return `${state.rounds} ROUNDS DONE`;
    return round;
  },

  phases: [
    {
      id: 'write',
      durationMs: (ctx) => num(ctx.config, 'writeMs'),
      onEnter(ctx, state) {
        ctx.scores.clearDeltas();
        state.assignments = buildAssignments(state, ctx.players);
        state.matchups = [];
        state.matchupIndex = 0;
      },
      onAction(ctx, state, playerId, action) {
        if (action.type !== 'vibelash.answer') return;
        const assignment = pendingFor(state, playerId);
        if (!assignment) return;
        const text = action.text.trim().slice(0, ANSWER_MAX_LENGTH);
        if (!text) return;
        assignment.answers.set(playerId, text);
      },
      isComplete(ctx, state) {
        return outstandingWriters(state, ctx).length === 0;
      },
      next(_ctx, state) {
        state.matchups = buildMatchups(state);
        state.matchupIndex = 0;
        return state.matchups.length > 0 ? 'vote' : 'scoreboard';
      },
    },
    {
      id: 'vote',
      durationMs: (ctx) => num(ctx.config, 'voteMs'),
      onEnter(ctx, state) {
        ctx.scores.clearDeltas();
        void state;
      },
      onAction(ctx, state, playerId, action) {
        if (action.type !== 'vibelash.vote') return;
        const matchup = state.matchups[state.matchupIndex];
        if (!matchup) return;
        // Authors cannot vote on their own matchup.
        if (matchup.entries.some((e) => e.playerId === playerId)) return;
        if (!ctx.player(playerId)) return;
        matchup.votes.set(playerId, action.slot === 'A' ? 0 : 1);
      },
      isComplete(ctx, state) {
        const matchup = state.matchups[state.matchupIndex];
        if (!matchup) return true;
        const eligible = eligibleVoters(ctx, matchup);
        // Zero eligible voters (tiny room, or everyone dropped) resolves at
        // once rather than making the room watch an empty clock.
        return matchup.votes.size >= eligible.length;
      },
      next(ctx, state) {
        const matchup = state.matchups[state.matchupIndex];
        if (matchup) scoreMatchup(ctx, state, matchup);
        return 'reveal';
      },
    },
    {
      id: 'reveal',
      durationMs: (ctx) => num(ctx.config, 'revealMs'),
      next(_ctx, state) {
        state.matchupIndex += 1;
        if (state.matchupIndex < state.matchups.length) return 'vote';
        // Round over. Take a beat before the next one's prompts land.
        if (state.round < state.rounds) return 'interlude';
        return 'scoreboard';
      },
    },
    interludePhase<VibelashState>({
      id: 'interlude',
      next(_ctx, state) {
        state.round += 1;
        return 'write';
      },
    }),
    {
      id: 'scoreboard',
      durationMs: (ctx) => num(ctx.config, 'scoreboardMs'),
      next: () => null,
    },
  ],

  hostView(ctx, state, phaseId): HostView {
    if (phaseId === 'write') {
      const waitingOn = outstandingWriters(state, ctx);
      return {
        kind: 'vibelash.write',
        waiting: {
          done: ctx.connected.length - waitingOn.length,
          total: ctx.connected.length,
          names: waitingOn.map((p) => p.name),
        },
        scores: ctx.scores.standings(ctx.players),
      };
    }

    const matchup = state.matchups[state.matchupIndex];

    if (phaseId === 'vote' && matchup) {
      return {
        kind: 'vibelash.matchup',
        prompt: matchup.prompt,
        matchupIndex: state.matchupIndex,
        matchupCount: state.matchups.length,
        answers: matchup.entries.map((entry, i) => ({
          slot: i === 0 ? ('A' as const) : ('B' as const),
          text: entry.text,
        })),
        votesIn: matchup.votes.size,
        voterCount: eligibleVoters(ctx, matchup).length,
      };
    }

    if (phaseId === 'interlude') {
      return {
        kind: 'interlude',
        title: `Round ${state.round + 1} of ${state.rounds}`,
        sub: 'New prompts, higher stakes',
        scores: ctx.scores.standings(ctx.players),
      };
    }

    if (phaseId === 'reveal' && matchup) {
      const answers = answerViews(ctx, matchup);
      const [a, b] = answers as [VibelashAnswerView, VibelashAnswerView];
      const leader = a.votes >= b.votes ? a : b;
      const trailer = leader === a ? b : a;
      const headline =
        a.votes === b.votes
          ? `Dead heat, ${a.votes} to ${b.votes}`
          : `${leader.authorName} wins it, ${leader.votes} to ${trailer.votes}`;

      const last =
        state.matchupIndex === state.matchups.length - 1 && state.round === state.rounds;
      return {
        kind: 'vibelash.reveal',
        headline,
        answers,
        nextIn:
          last
            ? 'Final scores next…'
            : state.matchupIndex === state.matchups.length - 1
              ? `Round ${state.round + 1} next…`
              : 'Next matchup in 5…',
      };
    }

    return {
      kind: 'scoreboard',
      headline: winnerHeadline(ctx),
      standings: ctx.scores.standings(ctx.players),
      isSessionFinal: false,
    };
  },

  phoneView(ctx, state, phaseId, playerId): PhoneView {
    if (phaseId === 'write') {
      const assignment = pendingFor(state, playerId);
      if (!assignment) {
        return {
          kind: 'idle',
          headline: 'Sent.',
          sub: 'Look up. We’ll buzz you when the voting starts.',
        };
      }
      return {
        kind: 'vibelash.write',
        prompt: assignment.prompt,
        maxLength: ANSWER_MAX_LENGTH,
        submitted: false,
      };
    }

    const matchup = state.matchups[state.matchupIndex];

    if (phaseId === 'vote' && matchup) {
      const spectating = matchup.entries.some((e) => e.playerId === playerId);
      const voted = matchup.votes.get(playerId);
      return {
        kind: 'vibelash.vote',
        matchupIndex: state.matchupIndex,
        matchupCount: state.matchups.length,
        answers: matchup.entries.map((entry, i) => ({
          slot: i === 0 ? ('A' as const) : ('B' as const),
          text: entry.text,
        })),
        spectating,
        votedSlot: voted === undefined ? null : voted === 0 ? 'A' : 'B',
      };
    }

    if (phaseId === 'reveal' || phaseId === 'interlude') {
      return { kind: 'idle', headline: 'Heads up.', sub: 'The big screen has it.' };
    }

    return { kind: 'idle', headline: 'That’s the game.', sub: 'Check the scores.' };
  },

  onPlayerLeave(ctx, state, playerId) {
    // Their unanswered slots become fillers when matchups are built; nothing
    // to unwind here. Votes already cast stand.
    void ctx;
    void state;
    void playerId;
  },
});

function winnerHeadline(ctx: ModeContext): string {
  const [top] = ctx.scores.standings(ctx.players);
  return top ? `${top.name} takes Vibelash` : 'Nobody scored';
}
