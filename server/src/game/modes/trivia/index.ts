import type { HostView, PhoneView, PlayerId, TriviaOptionView } from '@gn/shared';
import { defineGameMode, type ModeContext } from '../../GameMode.js';
import { Collection } from '../../engine/Collection.js';
import { shuffle } from '../../engine/random.js';
import { interludePhase } from '../../engine/interlude.js';
import { planQuestions, validateSubmission, type TriviaSubmission } from './plan.js';

/* -------------------------------------------------------------- constants */

const DEFAULTS = {
  /** Questions each player writes about themselves. */
  questionsPerPlayer: 2,
  /** Hard cap on questions actually played, however many were written. */
  maxQuestions: 12,
  collectMs: 180_000,
  guessMs: 20_000,
  revealMs: 8_000,
  scoreboardMs: 10_000,
  correctGuessPoints: 1_000,
  /** Paid to the subject for each player who got their question right. */
  subjectPointsPerCorrect: 300,
};

const num = (config: Record<string, unknown>, key: keyof typeof DEFAULTS): number => {
  const raw = config[key];
  return typeof raw === 'number' && raw > 0 ? raw : DEFAULTS[key];
};

/* ------------------------------------------------------------------ state */

interface PlayedQuestion extends TriviaSubmission {
  /** Options in their shuffled display order. */
  options: Array<{ id: string; text: string; correct: boolean }>;
  /** guesserId -> optionId. */
  guesses: Map<PlayerId, string>;
  scored: boolean;
}

interface TriviaState {
  collection: Collection<TriviaSubmission>;
  questions: PlayedQuestion[];
  index: number;
  seq: number;
}

/* ------------------------------------------------------------------- mode */

export const trivia = defineGameMode<TriviaState>({
  id: 'trivia',
  name: 'Friend trivia',
  accent: '#A8F39B',
  minPlayers: 3,
  maxPlayers: 12,
  initialPhase: 'collect',

  createState(ctx) {
    return {
      collection: new Collection<TriviaSubmission>(
        num(ctx.config, 'questionsPerPlayer'),
      ),
      questions: [],
      index: 0,
      seq: 0,
    };
  },

  chrome(_ctx, state, phaseId) {
    if (phaseId === 'collect') return 'COLLECTING QUESTIONS';
    if (phaseId === 'scoreboard') return 'ALL QUESTIONS DONE';
    // Name the question that is coming, matching the headline underneath.
    if (phaseId === 'interlude') {
      return `QUESTION ${state.index + 2} OF ${state.questions.length} NEXT`;
    }
    const label = `QUESTION ${state.index + 1} OF ${state.questions.length}`;
    return phaseId === 'reveal' ? `${label} · ANSWER` : label;
  },

  phases: [
    {
      id: 'collect',
      durationMs: (ctx) => num(ctx.config, 'collectMs'),
      onEnter(ctx) {
        ctx.scores.clearDeltas();
      },
      onAction(ctx, state, playerId, action) {
        if (action.type === 'trivia.typing') {
          state.collection.markTyping(playerId);
          return;
        }

        // The host may start early once everyone has written at least one.
        if (action.type === 'host.advance') {
          if (state.collection.canStart(ctx.players)) ctx.goTo('question');
          return;
        }

        if (action.type !== 'trivia.submit') return;
        const problem = validateSubmission(action);
        if (problem) return;

        state.seq += 1;
        state.collection.submit(playerId, {
          id: `q${state.seq}`,
          subjectId: playerId,
          question: action.question.trim(),
          truth: action.truth.trim(),
          lies: [action.lies[0].trim(), action.lies[1].trim()],
        });
      },
      isComplete(ctx, state) {
        return state.collection.isComplete(ctx.players);
      },
      next(ctx, state) {
        buildQuestions(ctx, state);
        return state.questions.length > 0 ? 'question' : 'scoreboard';
      },
    },
    {
      id: 'question',
      durationMs: (ctx) => num(ctx.config, 'guessMs'),
      onEnter(ctx, state) {
        ctx.scores.clearDeltas();
        // Entering from an early host start: the plan has not been built yet.
        if (state.questions.length === 0) buildQuestions(ctx, state);
        if (state.questions.length === 0) ctx.goTo('scoreboard');
      },
      onAction(ctx, state, playerId, action) {
        if (action.type !== 'trivia.guess') return;
        const question = state.questions[state.index];
        if (!question) return;
        // The subject sits out their own question.
        if (question.subjectId === playerId) return;
        if (!question.options.some((o) => o.id === action.optionId)) return;
        question.guesses.set(playerId, action.optionId);
      },
      isComplete(ctx, state) {
        const question = state.questions[state.index];
        if (!question) return true;
        return question.guesses.size >= guessers(ctx, question).length;
      },
      next(ctx, state) {
        const question = state.questions[state.index];
        if (question && !question.scored) scoreQuestion(ctx, question);
        return 'reveal';
      },
    },
    {
      id: 'reveal',
      durationMs: (ctx) => num(ctx.config, 'revealMs'),
      next(_ctx, state) {
        return state.index + 1 < state.questions.length ? 'interlude' : 'scoreboard';
      },
    },
    interludePhase<TriviaState>({
      id: 'interlude',
      next(_ctx, state) {
        state.index += 1;
        return 'question';
      },
    }),
    {
      id: 'scoreboard',
      durationMs: (ctx) => num(ctx.config, 'scoreboardMs'),
      next: () => null,
    },
  ],

  hostView(ctx, state, phaseId): HostView {
    if (phaseId === 'collect') {
      return {
        kind: 'trivia.collect',
        waiting: state.collection.progress(ctx.players),
        lines: ctx.players.map((player) => ({
          name: player.name,
          color: player.color,
          submitted: state.collection.countFor(player.id),
          typing: state.collection.isTyping(player.id),
        })),
        canStart: state.collection.canStart(ctx.players),
      };
    }

    const question = state.questions[state.index];

    if (phaseId === 'question' && question) {
      const subject = ctx.player(question.subjectId);
      return {
        kind: 'trivia.question',
        subjectName: subject?.name ?? 'Someone',
        subjectColor: subject?.color ?? '#A8F39B',
        question: question.question,
        options: question.options.map((o) => ({ id: o.id, text: o.text })),
        guessesIn: question.guesses.size,
        guesserCount: guessers(ctx, question).length,
        questionIndex: state.index,
        questionCount: state.questions.length,
      };
    }

    if (phaseId === 'interlude') {
      return {
        kind: 'interlude',
        title: `Question ${state.index + 2} of ${state.questions.length}`,
        sub: 'This one’s about somebody else',
        scores: ctx.scores.standings(ctx.players),
      };
    }

    if (phaseId === 'reveal' && question) {
      const subject = ctx.player(question.subjectId);
      const options: TriviaOptionView[] = question.options.map((option) => ({
        id: option.id,
        text: option.text,
        correct: option.correct,
        guesserNames: [...question.guesses.entries()]
          .filter(([, optionId]) => optionId === option.id)
          .map(([guesserId]) => ctx.player(guesserId)?.name ?? '—'),
      }));
      return {
        kind: 'trivia.reveal',
        subjectName: subject?.name ?? 'Someone',
        question: question.question,
        options,
        scores: ctx.scores.standings(ctx.players, true),
      };
    }

    const [top] = ctx.scores.standings(ctx.players);
    return {
      kind: 'scoreboard',
      headline: top ? `${top.name} knows everyone` : 'Nobody knows anyone',
      standings: ctx.scores.standings(ctx.players),
      isSessionFinal: false,
    };
  },

  phoneView(ctx, state, phaseId, playerId): PhoneView {
    if (phaseId === 'collect') {
      const done = state.collection.countFor(playerId);
      return {
        kind: 'trivia.collect',
        step: Math.min(done + 1, state.collection.required),
        steps: state.collection.required,
        submitted: done >= state.collection.required,
      };
    }

    const question = state.questions[state.index];

    if (phaseId === 'question' && question) {
      // The subject gets the sit-out screen, never the options.
      if (question.subjectId === playerId) {
        return {
          kind: 'trivia.sitout',
          initial: (ctx.player(playerId)?.name ?? '?').slice(0, 1).toUpperCase(),
          guessesIn: question.guesses.size,
          guesserCount: guessers(ctx, question).length,
          questionIndex: state.index,
          questionCount: state.questions.length,
        };
      }
      const subject = ctx.player(question.subjectId);
      return {
        kind: 'trivia.guess',
        subjectName: subject?.name ?? 'Someone',
        subjectColor: subject?.color ?? '#A8F39B',
        question: question.question,
        options: question.options.map((o) => ({ id: o.id, text: o.text })),
        guessedId: question.guesses.get(playerId) ?? null,
        questionIndex: state.index,
        questionCount: state.questions.length,
      };
    }

    if (phaseId === 'reveal' || phaseId === 'interlude') {
      return { kind: 'idle', headline: 'Look up.', sub: 'The answer is on the big screen.' };
    }

    return { kind: 'idle', headline: 'That’s the lot.', sub: 'Check the scores.' };
  },
});

/* ---------------------------------------------------------------- helpers */

/** Everyone who may guess: connected, and not the subject. */
function guessers(ctx: ModeContext, question: PlayedQuestion) {
  return ctx.connected.filter((p) => p.id !== question.subjectId);
}

function buildQuestions(ctx: ModeContext, state: TriviaState): void {
  const submissions = state.collection.all().map((entry) => entry.item);
  const planned = planQuestions(submissions, num(ctx.config, 'maxQuestions'));

  state.questions = planned.map((entry) => ({
    ...entry,
    // Shuffle per question so the truth is not always in the same slot.
    options: shuffle([
      { id: `${entry.id}-t`, text: entry.truth, correct: true },
      { id: `${entry.id}-l1`, text: entry.lies[0], correct: false },
      { id: `${entry.id}-l2`, text: entry.lies[1], correct: false },
    ]),
    guesses: new Map<PlayerId, string>(),
    scored: false,
  }));
  state.index = 0;
}

/**
 * Score one question.
 *
 * A correct guess pays 1000. The subject takes 300 for each player who got it
 * right — which rewards writing a fair, knowable question rather than an
 * impossible gotcha nobody can land.
 */
function scoreQuestion(ctx: ModeContext, question: PlayedQuestion): void {
  question.scored = true;
  const correctId = question.options.find((o) => o.correct)?.id;
  if (!correctId) return;

  let correctCount = 0;
  for (const [guesserId, optionId] of question.guesses.entries()) {
    if (optionId !== correctId) continue;
    correctCount += 1;
    ctx.scores.award(guesserId, num(ctx.config, 'correctGuessPoints'));
  }

  ctx.scores.award(
    question.subjectId,
    correctCount * num(ctx.config, 'subjectPointsPerCorrect'),
  );
}
