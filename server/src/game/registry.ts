import { GAME_CATALOGUE, type GameCatalogueResponse } from '@gn/shared';
import type { GameMode } from './GameMode.js';
import { vibelash } from './modes/vibelash/index.js';
import { vibinit } from './modes/vibinit/index.js';
import { trivia } from './modes/trivia/index.js';

/**
 * The one file a new game mode has to touch.
 *
 * Modes register themselves here; nothing in `rooms/` or `socket/` ever
 * imports a concrete mode. The catalogue in `@gn/shared` describes all three
 * games for the lobby artwork — this registry decides which of them the server
 * will actually start, so an unbuilt mode still renders a fully designed card
 * that simply reports itself as unavailable.
 */
const registry = new Map<string, GameMode<unknown>>();

export function registerGameMode(mode: GameMode<any>): void {
  if (registry.has(mode.id)) {
    throw new Error(`Duplicate game mode id: ${mode.id}`);
  }
  if (!GAME_CATALOGUE.some((game) => game.id === mode.id)) {
    // A mode with no catalogue entry would be unreachable from the lobby.
    throw new Error(`Game mode "${mode.id}" is missing from the shared catalogue`);
  }
  registry.set(mode.id, mode as GameMode<unknown>);
}

export function getGameMode(id: string): GameMode<unknown> | undefined {
  return registry.get(id);
}

export function isGameModeAvailable(id: string): boolean {
  return registry.has(id);
}

/** Response for `GET /api/game-modes`, consumed by the host lobby. */
export function gameCatalogue(): GameCatalogueResponse {
  return {
    modes: GAME_CATALOGUE.map((game) => ({
      ...game,
      available: registry.has(game.id),
    })),
  };
}

/** Registration site for built-in modes. The only file a new mode edits. */
export function registerBuiltInGameModes(): void {
  registerGameMode(vibelash);
  registerGameMode(vibinit);
  registerGameMode(trivia);
}
