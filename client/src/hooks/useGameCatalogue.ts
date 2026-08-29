import { useEffect, useState } from 'react';
import { type GameCatalogueResponse, type GameId } from '@gn/shared';

/**
 * Which game modes the server will actually accept.
 *
 * The card artwork comes from the shared catalogue so the lobby renders
 * instantly, but whether a mode is *playable* is the server's call — that way
 * a mode can ship without a client release, and an unbuilt mode still shows a
 * fully designed card.
 */
export function useGameCatalogue(): GameId[] {
  const [available, setAvailable] = useState<GameId[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/game-modes', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: GameCatalogueResponse | null) => {
        if (!body) return;
        setAvailable(body.modes.filter((m) => m.available).map((m) => m.id));
      })
      .catch(() => {
        // Offline or asleep. The lobby still renders every card; they just
        // stay inert until the fetch succeeds on a later mount.
      });
    return () => controller.abort();
  }, []);

  return available;
}
