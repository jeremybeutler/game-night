import type {
  ActionType,
  HostView,
  PhoneView,
  PlayerId,
  VibinitRevealVote,
} from '@gn/shared';
import { defineGameMode, type ModeContext } from '../../GameMode.js';
import { sample } from '../../engine/random.js';
import { interludePhase } from '../../engine/interlude.js';
import { loadVibinitPrompts, type VibinitPrompt } from '../../content.js';
import { pickFaker } from './faker.js';

/* -------------------------------------------------------------- constants */

const DEFAULTS = {
  rounds: 5,
  /**
   * How long players get to read their prompt before the starting gun.
   *
   * This is the only window anyone has to actually read and think, and the
   * real prompts run to 98 characters — "How many people in this room have you
   * known longer than five years? (0–5, five means five or more)" is about six
   * seconds of reading before you have even started counting. Five seconds
   * meant the room was still reading when the cue fired, which is unfair to
   * everyone and lethal to the Faker, who has to improvise a plausible answer
   * from a vaguer prompt.
   */
  readMs: 12_000,
  /** The starting gun: 3 · 2 · 1 · act. */
  cueMs: 4_000,
  discussMs: 60_000,
  voteMs: 30_000,
  revealMs: 12_000,
  titlesMs: 15_000,
  sleuthPoints: 800,
  /** Per player who voted for the wrong person. */
  fakerPerWrongVote: 500,
  /** On top, if the room fails to catch them. */
  fakerUncaughtBonus: 1_500,
};

/** How the room decides whether the Faker was caught. */
export type CatchRule = 'majority' | 'unanimous';

export const ACTION_SUBLINE: Record<ActionType, string> = {
  hands: 'Check your phone, then look up',
  fingers: 'Zero to five · your phone says how many',
  point: 'One arm, one person, no hedging',
};

const ACTION_LABEL: Record<ActionType, string> = {
  hands: 'Hands up',
  fingers: 'Fingers',
  point: 'Point at someone',
};

/* ------------------------------------------------------------------ state */

interface Round {
  prompt: VibinitPrompt;
  fakerId: PlayerId;
  /** voterId -> accusedId. Includes the Faker's own vote. */
  votes: Map<PlayerId, PlayerId>;
  caught: boolean;
  resolved: boolean;
}

interface VibinitState {
  round: number;
  rounds: number;
  pool: VibinitPrompt[];
  usedIds: Set<string>;
  current: Round | null;
  previousFakerId: PlayerId | null;
  /** Points earned while Faking, for the Best Faker title. */
  fakerPoints: Map<PlayerId, number>;
  /** Correct accusations, for the Best Sleuth title. */
  sleuthHits: Map<PlayerId, number>;
  fakedRounds: Map<PlayerId, number>;
}

const num = (config: Record<string, unknown>, key: keyof typeof DEFAULTS): number => {
  const raw = config[key];
  return typeof raw === 'number' && raw > 0 ? raw : DEFAULTS[key];
};

/**
 * The reading window. `introMs` is still honoured as the older name for the
 * same phase, so any saved config keeps working.
 */
function readMs(config: Record<string, unknown>): number {
  for (const key of ['readMs', 'introMs'] as const) {
    const raw = config[key];
    if (typeof raw === 'number' && raw > 0) return raw;
  }
  return DEFAULTS.readMs;
}

function catchRule(config: Record<string, unknown>): CatchRule {
  return config.catchRule === 'unanimous' ? 'unanimous' : 'majority';
}

/**
 * Did the room catch them?
 *
 * Only sleuth votes count. The Faker votes too — not voting would be the
 * loudest possible tell — but their own ballot is excluded from the tally,
 * which is also what the mock's "5 OF 7 VOTES FOUND HIM" implies with eight
 * players in the room.
 */
export function wasCaught(
  votesForFaker: number,
  sleuthVotes: number,
  rule: CatchRule,
): boolean {
  if (sleuthVotes === 0) return false;
  return rule === 'unanimous'
    ? votesForFaker === sleuthVotes
    : votesForFaker > sleuthVotes / 2;
}

function sleuthBallots(round: Round): Array<[PlayerId, PlayerId]> {
  return [...round.votes.entries()].filter(([voterId]) => voterId !== round.fakerId);
}

/* ------------------------------------------------------------------- mode */

export const vibinit = defineGameMode<VibinitState>({
  id: 'vibinit',
  name: 'Vibin’ It',
  accent: '#256CFA',
  minPlayers: 3,
  maxPlayers: 12,
  initialPhase: 'intro',

  createState(ctx) {
    return {
      round: 1,
      rounds: num(ctx.config, 'rounds'),
      pool: loadVibinitPrompts(),
      usedIds: new Set<string>(),
      current: null,
      previousFakerId: null,
      fakerPoints: new Map<PlayerId, number>(),
      sleuthHits: new Map<PlayerId, number>(),
      fakedRounds: new Map<PlayerId, number>(),
    };
  },

  chrome(_ctx, state, phaseId) {
    const round = `ROUND ${state.round} OF ${state.rounds}`;
    switch (phaseId) {
      case 'discuss':
        return `${round} · DISCUSS`;
      case 'vote':
        return `${round} · VOTING`;
      case 'reveal':
        return `${round} · REVEAL`;
      case 'interlude':
        // Name the round that is coming, matching the headline underneath.
        return `ROUND ${state.round + 1} OF ${state.rounds} NEXT`;
      case 'titles':
        return `${state.rounds} ROUNDS DONE`;
      default:
        return round;
    }
  },

  phases: [
    {
      id: 'intro',
      durationMs: (ctx) => readMs(ctx.config),
      onEnter(ctx, state) {
        ctx.scores.clearDeltas();

        const unused = state.pool.filter((p) => !state.usedIds.has(p.id));
        const [prompt] = sample(unused.length > 0 ? unused : state.pool, 1);
        if (!prompt) throw new Error('No Vibin’ It prompts available');
        state.usedIds.add(prompt.id);

        // Rotate so nobody Fakes twice running.
        const fakerId = pickFaker(ctx.players, state.previousFakerId);
        state.previousFakerId = fakerId;
        state.fakedRounds.set(fakerId, (state.fakedRounds.get(fakerId) ?? 0) + 1);

        state.current = {
          prompt,
          fakerId,
          votes: new Map<PlayerId, PlayerId>(),
          caught: false,
          resolved: false,
        };
      },
      next: () => 'cue',
    },
    {
      id: 'cue',
      durationMs: (ctx) => num(ctx.config, 'cueMs'),
      next: () => 'discuss',
    },
    {
      id: 'discuss',
      durationMs: (ctx) => num(ctx.config, 'discussMs'),
      next: () => 'vote',
    },
    {
      id: 'vote',
      durationMs: (ctx) => num(ctx.config, 'voteMs'),
      onAction(ctx, state, playerId, action) {
        if (action.type !== 'vibinit.vote') return;
        const round = state.current;
        if (!round) return;
        // No voting for yourself, and only for someone actually in the room.
        if (action.targetId === playerId) return;
        if (!ctx.player(action.targetId)) return;
        round.votes.set(playerId, action.targetId);
      },
      isComplete(ctx, state) {
        const round = state.current;
        if (!round) return true;
        // Everyone still connected votes, the Faker included.
        return round.votes.size >= ctx.connected.length;
      },
      next(ctx, state) {
        const round = state.current;
        if (round && !round.resolved) resolveRound(ctx, state, round);
        return 'reveal';
      },
    },
    {
      id: 'reveal',
      durationMs: (ctx) => num(ctx.config, 'revealMs'),
      next(_ctx, state) {
        // A beat before the next round: this game asks people to stand up and
        // act, so being thrown straight into the next prompt is worst here.
        if (state.round < state.rounds) return 'interlude';
        return 'titles';
      },
    },
    interludePhase<VibinitState>({
      id: 'interlude',
      next(_ctx, state) {
        state.round += 1;
        return 'intro';
      },
    }),
    {
      id: 'titles',
      durationMs: (ctx) => num(ctx.config, 'titlesMs'),
      next: () => null,
    },
  ],

  hostView(ctx, state, phaseId): HostView {
    const round = state.current;

    if (phaseId === 'intro' && round) {
      return {
        kind: 'vibinit.intro',
        actionType: round.prompt.actionType,
        subline: ACTION_SUBLINE[round.prompt.actionType],
      };
    }

    if (phaseId === 'cue' && round) {
      return {
        kind: 'vibinit.cue',
        actionLabel: ACTION_LABEL[round.prompt.actionType],
      };
    }

    if (phaseId === 'interlude') {
      return {
        kind: 'interlude',
        title: `Round ${state.round + 1} of ${state.rounds}`,
        sub: 'Phones up, then heads up',
        scores: ctx.scores.standings(ctx.players),
      };
    }

    if (phaseId === 'discuss') {
      return { kind: 'vibinit.discuss', players: ctx.players };
    }

    if (phaseId === 'vote' && round) {
      const lines = ctx.players.map((player) => ({
        playerId: player.id,
        name: player.name,
        color: player.color,
        voted: round.votes.has(player.id),
      }));
      return {
        kind: 'vibinit.voting',
        lines,
        votesIn: round.votes.size,
        voterCount: ctx.connected.length,
        waitingNames: lines.filter((l) => !l.voted).map((l) => l.name),
      };
    }

    if (phaseId === 'reveal' && round) {
      const faker = ctx.player(round.fakerId);
      const votes: VibinitRevealVote[] = [...round.votes.entries()].map(
        ([voterId, targetId]) => ({
          voterName: ctx.player(voterId)?.name ?? '—',
          targetName: ctx.player(targetId)?.name ?? '—',
          correct: targetId === round.fakerId,
        }),
      );
      return {
        kind: 'vibinit.reveal',
        realPrompt: round.prompt.real,
        fakerPrompt: round.prompt.faker,
        fakerName: faker?.name ?? 'Someone',
        fakerColor: faker?.color ?? '#256CFA',
        caught: round.caught,
        votes,
        scores: ctx.scores.standings(ctx.players, true),
      };
    }

    return titlesView(ctx, state);
  },

  /**
   * Per-player render.
   *
   * The ONLY difference between the Faker's frame and everyone else's is which
   * string lands in `prompt`. There is no `isFaker` field on the wire, so the
   * client has nothing to branch on even if someone opens dev tools — see the
   * structural-equality assertion in the game smoke test.
   */
  phoneView(ctx, state, phaseId, playerId): PhoneView {
    const round = state.current;

    if ((phaseId === 'intro' || phaseId === 'cue') && round) {
      return {
        kind: 'vibinit.prompt',
        actionLabel: ACTION_LABEL[round.prompt.actionType],
        prompt:
          playerId === round.fakerId ? round.prompt.faker : round.prompt.real,
      };
    }

    if (phaseId === 'discuss') {
      return { kind: 'vibinit.discuss' };
    }

    if (phaseId === 'vote' && round) {
      return {
        kind: 'vibinit.vote',
        candidates: ctx.players.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
        })),
        selfId: playerId,
        votedFor: round.votes.get(playerId) ?? null,
      };
    }

    if (phaseId === 'reveal' || phaseId === 'interlude') {
      return { kind: 'idle', headline: 'Look up.', sub: 'The big screen has it.' };
    }

    return { kind: 'idle', headline: 'That’s the game.', sub: 'Check the titles.' };
  },

  onPlayerLeave(_ctx, state, playerId) {
    // A vote already cast stands; the leaver simply stops being waited on.
    void state;
    void playerId;
  },
});

/* ---------------------------------------------------------------- scoring */

/**
 * Score the round.
 *
 * Sleuths who name the Faker take 800. The Faker takes 500 for every sleuth
 * they fooled, plus 1500 if the room fails to catch them outright.
 */
function resolveRound(ctx: ModeContext, state: VibinitState, round: Round): void {
  round.resolved = true;

  const ballots = sleuthBallots(round);
  const correct = ballots.filter(([, targetId]) => targetId === round.fakerId);
  round.caught = wasCaught(correct.length, ballots.length, catchRule(ctx.config));

  const sleuthPoints = num(ctx.config, 'sleuthPoints');
  for (const [voterId] of correct) {
    ctx.scores.award(voterId, sleuthPoints);
    state.sleuthHits.set(voterId, (state.sleuthHits.get(voterId) ?? 0) + 1);
  }

  const wrong = ballots.length - correct.length;
  let fakerEarned = wrong * num(ctx.config, 'fakerPerWrongVote');
  if (!round.caught) fakerEarned += num(ctx.config, 'fakerUncaughtBonus');

  ctx.scores.award(round.fakerId, fakerEarned);
  state.fakerPoints.set(
    round.fakerId,
    (state.fakerPoints.get(round.fakerId) ?? 0) + fakerEarned,
  );
}

/* ----------------------------------------------------------------- titles */

function titlesView(ctx: ModeContext, state: VibinitState): HostView {
  const standings = ctx.scores.standings(ctx.players);
  const winner = standings[0] ?? null;

  const best = (map: Map<PlayerId, number>): { id: PlayerId; points: number } | null => {
    let bestId: PlayerId | null = null;
    let bestValue = 0;
    for (const [id, value] of map.entries()) {
      if (value > bestValue) {
        bestValue = value;
        bestId = id;
      }
    }
    return bestId ? { id: bestId, points: bestValue } : null;
  };

  const faker = best(state.fakerPoints);
  const sleuth = best(state.sleuthHits);

  return {
    kind: 'vibinit.titles',
    winner,
    bestFaker: faker
      ? {
          name: ctx.player(faker.id)?.name ?? 'Someone',
          points: faker.points,
          reason:
            state.fakedRounds.get(faker.id) === 1
              ? 'Got away with it once, spectacularly'
              : 'Lied to your face, repeatedly',
        }
      : null,
    bestSleuth: sleuth
      ? {
          name: ctx.player(sleuth.id)?.name ?? 'Someone',
          points: sleuth.points,
          reason:
            sleuth.points === 1
              ? 'Called it exactly once, and was right'
              : `Called it right ${sleuth.points} times`,
        }
      : null,
  };
}
