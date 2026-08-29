import { useState } from 'react';
import { gameById, type GameId } from '@gn/shared';
import { useHostRoom } from '../hooks/useHostRoom';
import { useServerWake } from '../hooks/useServerWake';
import { useGameCatalogue } from '../hooks/useGameCatalogue';
import { HostStage } from '../design/HostStage';
import { HostLanding } from './HostLanding';
import { HostLobby } from './HostLobby';

/**
 * The host screen container: owns room state, picks which stage to show.
 * Both stages are presentational, which keeps them trivially reviewable
 * against the design.
 */
export function Host() {
  const room = useHostRoom();
  const wake = useServerWake(room.connected);
  const availableModes = useGameCatalogue();
  const [unavailableNotice, setUnavailableNotice] = useState<string | null>(null);

  const onPick = (id: GameId): void => {
    if (availableModes.includes(id)) {
      // Stage 2+: hand off to the game layer.
      return;
    }
    setUnavailableNotice(`${gameById(id)?.name ?? 'That game'} isn’t built yet.`);
  };

  // Same-origin by construction, so these are right locally and in production
  // with no configuration. The code rides in the query string so a scanned
  // link only has to ask for a name.
  const origin = location.origin;
  const joinUrl = room.snapshot
    ? `${origin}/play?code=${room.snapshot.code}`
    : `${origin}/play`;
  const displayUrl = `${location.host}/play`;

  return (
    <HostStage>
      {room.snapshot ? (
        <HostLobby
          snapshot={room.snapshot}
          joinUrl={joinUrl}
          displayUrl={displayUrl}
          connected={room.connected}
          availableModes={availableModes}
          onPick={onPick}
          unavailableNotice={unavailableNotice}
        />
      ) : (
        <HostLanding
          onStart={() => void room.createRoom()}
          busy={room.status === 'working'}
          connected={room.connected}
          wake={wake}
          roomEnded={room.roomEnded}
        />
      )}
    </HostStage>
  );
}
