import { useCallback, useState } from 'react';
import { EVENTS, gameById, type GameId, type Result, type RoomSnapshot } from '@gn/shared';
import { useHostRoom } from '../hooks/useHostRoom';
import { useServerWake } from '../hooks/useServerWake';
import { useGameCatalogue } from '../hooks/useGameCatalogue';
import { useHostFrame } from '../hooks/useGameFrame';
import { emitWithAck, getSocket } from '../lib/socket';
import { HostStage } from '../design/HostStage';
import { HostLanding } from './HostLanding';
import { HostLobby } from './HostLobby';
import { HostGame } from './games/HostGame';

/**
 * The host screen container: owns room state, picks which stage to show.
 * Every stage below is presentational, which keeps them reviewable against the
 * design side by side.
 */
export function Host() {
  const room = useHostRoom();
  const wake = useServerWake(room.connected);
  const availableModes = useGameCatalogue();
  const frame = useHostFrame();
  const socket = getSocket();
  const [notice, setNotice] = useState<string | null>(null);

  const onPick = useCallback(
    async (id: GameId): Promise<void> => {
      if (!availableModes.includes(id)) {
        setNotice(`${gameById(id)?.name ?? 'That game'} isn’t built yet.`);
        return;
      }
      setNotice(null);
      const result = await emitWithAck<Result<RoomSnapshot>>((ack) =>
        socket.emit(EVENTS.HOST_START_GAME, { gameModeId: id }, ack),
      ).catch(() => null);
      if (result && !result.ok) setNotice(result.error.message);
    },
    [availableModes, socket],
  );

  // Same-origin by construction, so these are right locally and in production
  // with no configuration. The code rides in the query string so a scanned
  // link only has to ask for a name.
  const joinUrl = room.snapshot
    ? `${location.origin}/play?code=${room.snapshot.code}`
    : `${location.origin}/play`;
  const displayUrl = `${location.host}/play`;

  return (
    <HostStage>
      {room.snapshot && frame && room.snapshot.phase === 'in-game' ? (
        <HostGame frame={frame} roomCode={room.snapshot.code} />
      ) : room.snapshot ? (
        <HostLobby
          snapshot={room.snapshot}
          joinUrl={joinUrl}
          displayUrl={displayUrl}
          connected={room.connected}
          availableModes={availableModes}
          onPick={(id) => void onPick(id)}
          unavailableNotice={notice}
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
