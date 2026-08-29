/**
 * Game-layer wire types.
 *
 * The room contract in `events.ts` is frozen; everything a game mode needs
 * travels inside `game:event` and `game:action` payloads, which is exactly the
 * seam that layer reserved. All three modes share these envelopes, so the
 * client has one renderer switch and one timer, not three.
 */
import type { PlayerId } from './types.js';

/* ------------------------------------------------------------------ timer */

/**
 * The timer is sent as an absolute deadline, never as a stream of ticks.
 *
 * Clients count down locally from `endsAt`, so a phone that misses a second of
 * network traffic still shows the right number, and a room of twelve phones
 * costs zero per-second messages. `durationMs` is what the depleting bar
 * measures itself against.
 */
export interface TimerSpec {
  endsAt: number;
  durationMs: number;
}

/* ----------------------------------------------------------------- shared */

/** A player as games refer to them: identity plus running score. */
export interface GamePlayer {
  id: PlayerId;
  name: string;
  color: string;
  connected: boolean;
  score: number;
}

/** Who the room is still waiting on, for "Waiting on N players". */
export interface WaitingOn {
  done: number;
  total: number;
  names: string[];
}

export interface ScoreLine {
  playerId: PlayerId;
  name: string;
  color: string;
  score: number;
  /** Points from the round that just resolved, for the +N flourish. */
  delta?: number;
}

/* -------------------------------------------------------------- vibelash */

export interface VibelashAnswerView {
  slot: 'A' | 'B';
  text: string;
  authorName: string;
  authorColor: string;
  votes: number;
  share: number;
  points: number;
  voterNames: string[];
}

/* ---------------------------------------------------------------- vibinit */

export type ActionType = 'hands' | 'fingers' | 'point';

export interface VibinitVoteLine {
  playerId: PlayerId;
  name: string;
  color: string;
  voted: boolean;
}

export interface VibinitRevealVote {
  voterName: string;
  targetName: string;
  correct: boolean;
}

/* ----------------------------------------------------------------- trivia */

export interface TriviaOptionView {
  id: string;
  text: string;
  correct?: boolean;
  guesserNames?: string[];
}

/* ------------------------------------------------------------- host views */

/**
 * Everything the shared screen can show. One discriminated union across all
 * three games, so the host renderer is a single exhaustive switch.
 */
export type HostView =
  /* --- Vibelash --- */
  | {
      kind: 'vibelash.write';
      waiting: WaitingOn;
      scores: ScoreLine[];
    }
  | {
      kind: 'vibelash.matchup';
      prompt: string;
      matchupIndex: number;
      matchupCount: number;
      answers: Array<Pick<VibelashAnswerView, 'slot' | 'text'>>;
      votesIn: number;
      voterCount: number;
    }
  | {
      kind: 'vibelash.reveal';
      headline: string;
      answers: VibelashAnswerView[];
      nextIn: string;
    }
  /* --- Vibin' It --- */
  | {
      kind: 'vibinit.intro';
      actionType: ActionType;
      subline: string;
    }
  | {
      /**
       * The starting gun. No timer bar by design — the client derives the
       * single numeral from the frame's own timer.
       */
      kind: 'vibinit.cue';
      actionLabel: string;
    }
  | {
      kind: 'vibinit.discuss';
      players: GamePlayer[];
    }
  | {
      kind: 'vibinit.voting';
      lines: VibinitVoteLine[];
      votesIn: number;
      voterCount: number;
      waitingNames: string[];
    }
  | {
      kind: 'vibinit.reveal';
      realPrompt: string;
      fakerPrompt: string;
      fakerName: string;
      fakerColor: string;
      caught: boolean;
      votes: VibinitRevealVote[];
      scores: ScoreLine[];
    }
  | {
      kind: 'vibinit.titles';
      winner: ScoreLine | null;
      bestFaker: { name: string; points: number; reason: string } | null;
      bestSleuth: { name: string; points: number; reason: string } | null;
    }
  /* --- Friend trivia --- */
  | {
      kind: 'trivia.collect';
      waiting: WaitingOn;
      lines: Array<{ name: string; color: string; submitted: number; typing: boolean }>;
      canStart: boolean;
    }
  | {
      kind: 'trivia.question';
      subjectName: string;
      subjectColor: string;
      question: string;
      options: TriviaOptionView[];
      guessesIn: number;
      guesserCount: number;
      questionIndex: number;
      questionCount: number;
    }
  | {
      kind: 'trivia.reveal';
      subjectName: string;
      question: string;
      options: TriviaOptionView[];
      scores: ScoreLine[];
    }
  /* --- shared --- */
  | {
      /**
       * The beat between rounds. Every game uses this rather than cutting
       * straight from one round's result into the next round's first screen,
       * which gave the room no time to look up.
       */
      kind: 'interlude';
      title: string;
      sub: string;
      /** Running standings, so the pause is also useful. */
      scores: ScoreLine[];
    }
  | {
      kind: 'scoreboard';
      headline: string;
      standings: ScoreLine[];
      /** Per-game breakdown for the session scoreboard. */
      breakdown?: Array<{ gameId: string; gameName: string; accent: string }>;
      isSessionFinal: boolean;
    };

/* ------------------------------------------------------------ phone views */

/** Everything a phone can show while a game is running. */
export type PhoneView =
  | { kind: 'idle'; headline: string; sub: string }
  | {
      kind: 'vibelash.write';
      prompt: string;
      maxLength: number;
      submitted: boolean;
    }
  | {
      kind: 'vibelash.vote';
      matchupIndex: number;
      matchupCount: number;
      answers: Array<{ slot: 'A' | 'B'; text: string }>;
      /** Set when this phone wrote one of the two answers. */
      spectating: boolean;
      votedSlot: 'A' | 'B' | null;
    }
  | {
      /**
       * Vibin' It prompt screen. The Faker gets this exact shape — only the
       * `prompt` string differs. There is deliberately no `isFaker` field:
       * the client cannot leak what it was never sent.
       */
      kind: 'vibinit.prompt';
      actionLabel: string;
      prompt: string;
    }
  | { kind: 'vibinit.discuss' }
  | {
      kind: 'vibinit.vote';
      candidates: Array<{ id: PlayerId; name: string; color: string }>;
      selfId: PlayerId;
      votedFor: PlayerId | null;
    }
  | {
      kind: 'trivia.collect';
      step: number;
      steps: number;
      submitted: boolean;
    }
  | {
      kind: 'trivia.guess';
      subjectName: string;
      subjectColor: string;
      question: string;
      options: Array<{ id: string; text: string }>;
      guessedId: string | null;
      questionIndex: number;
      questionCount: number;
    }
  | {
      kind: 'trivia.sitout';
      /** The viewer's own initial — they are the subject of this question. */
      initial: string;
      guessesIn: number;
      guesserCount: number;
      questionIndex: number;
      questionCount: number;
    };

/* --------------------------------------------------------------- envelope */

/**
 * What actually travels on `game:event`.
 *
 * `accent` and `gameName` ride along so the shell can theme itself without the
 * client keeping a lookup table in sync with the server's catalogue.
 */
export interface GameFrame<V> {
  gameId: string;
  gameName: string;
  accent: string;
  /** e.g. "ROUND 2 OF 3" or "ROUND 2 OF 3 · MATCHUP 1 OF 4". */
  chrome: string;
  phase: string;
  timer: TimerSpec | null;
  view: V;
}

export const GAME_EVENT = {
  HOST_FRAME: 'host:frame',
  PHONE_FRAME: 'phone:frame',
} as const;

/* --------------------------------------------------------------- actions */

/**
 * Everything that can travel on `game:action`.
 *
 * Almost all of these come from a phone. The `host.*` namespace is the
 * exception: the host screen sends those, and the transport only accepts them
 * from the host socket. Friend Trivia needs one so the host can start the
 * round early rather than waiting on a straggler's second question.
 */
export type GameActionPayload =
  | { type: 'host.advance' }
  | { type: 'vibelash.answer'; text: string }
  | { type: 'vibelash.vote'; slot: 'A' | 'B' }
  | { type: 'vibinit.vote'; targetId: PlayerId }
  | {
      type: 'trivia.submit';
      index: number;
      question: string;
      truth: string;
      lies: [string, string];
    }
  | { type: 'trivia.typing' }
  | { type: 'trivia.guess'; optionId: string };
