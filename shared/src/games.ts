/**
 * The game catalogue.
 *
 * Presentation metadata for the three modes, shared because both sides need
 * it: the host lobby renders the cards from this, and the server validates
 * mode ids against it. Whether a mode is actually *playable* is a separate
 * question — that comes from the server's registry as `available`, so the
 * lobby can show a designed card for a mode that isn't built yet.
 */

export const GAME_IDS = ['vibelash', 'vibinit', 'trivia'] as const;
export type GameId = (typeof GAME_IDS)[number];

export interface GameSummary {
  id: GameId;
  /** Display name, exactly as it appears on the card. */
  name: string;
  /** One-line description under the name. */
  tagline: string;
  /** Space Mono pill on the right of the card. */
  meta: string;
  /** Accent hex. One accent per game — see the accent rule in the design. */
  accent: string;
  /** True when the accent is light enough to need dark text on top. */
  accentIsLight: boolean;
  /**
   * The game this one is a riff on, shown in parentheses beside the name.
   * Only the punning titles need it — "Friend trivia" says what it is.
   */
  basedOn?: string;
  /** Extra warning rendered inside the card. Only Vibin' It has one. */
  notice?: string;
}

export const GAME_CATALOGUE: readonly GameSummary[] = [
  {
    id: 'vibelash',
    name: 'Vibelash',
    basedOn: 'Quiplash',
    tagline: 'Write something unhinged. Vote on whose was worse.',
    meta: '3 ROUNDS · 10 MIN',
    accent: '#FC835E',
    accentIsLight: true,
  },
  {
    id: 'vibinit',
    name: 'Vibin’ It',
    basedOn: 'Faking It',
    tagline: 'Everyone acts out a prompt at once. One of you got the wrong one.',
    meta: '5 ROUNDS · 20 MIN',
    accent: '#256CFA',
    accentIsLight: false,
    notice: 'SAME ROOM ONLY — YOU HAVE TO SEE EACH OTHER',
  },
  {
    id: 'trivia',
    name: 'Friend trivia',
    tagline: 'You write the questions. Everyone finds out who listens.',
    meta: '2 QUESTIONS EACH · 15 MIN',
    accent: '#A8F39B',
    accentIsLight: true,
  },
] as const;

export function gameById(id: string): GameSummary | undefined {
  return GAME_CATALOGUE.find((game) => game.id === id);
}

/** What `GET /api/game-modes` returns. */
export interface GameCatalogueResponse {
  modes: Array<GameSummary & { available: boolean }>;
}
