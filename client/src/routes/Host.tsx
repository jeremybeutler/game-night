import { useCallback, useState } from 'react';
import { EVENTS, gameById, type GameId, type Result, type RoomSnapshot } from '@gn/shared';
import { useHostRoom } from '../hooks/useHostRoom';
import { useServerWake } from '../hooks/useServerWake';
import { useGameCatalogue } from '../hooks/useGameCatalogue';
import { useHostFrame } from '../hooks/useGameFrame';
import { useHostAudio, useLobbyNarration } from '../hooks/useGameAudio';
import { emitWithAck, getSocket } from '../lib/socket';
import { HostStage } from '../design/HostStage';
import { HostLanding } from './HostLanding';
import { HostLobby } from './HostLobby';
import { HostGame } from './games/HostGame';
import { ScoreboardScreen } from './games/Scoreboard';
import { gameById as catalogueEntry } from '@gn/shared';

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
  /** The combined cross-game board, opened from the lobby. */
  const [showFinal, setShowFinal] = useState(false);

  // Music follows the room: the lobby bed while waiting, the game's own loop
  // once one starts, and intensity driven by the phase and its clock.
  const inGame = !!room.snapshot && room.snapshot.phase === 'in-game' && !!frame;
  useHostAudio(frame, !inGame);
  useLobbyNarration(room.snapshot?.players.length ?? 0, !!room.snapshot && !inGame);

  const onPick = useCallback(
    async (id: GameId): Promise<void> => {
      if (!availableModes.includes(id)) {
        setNotice(`${gameById(id)?.name ?? 'That game'} isn’t built yet.`);
        return;
      }
      setNotice(null);
      setShowFinal(false);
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

  const session = room.snapshot?.session;

  return (
    <HostStage>
      {room.snapshot && showFinal && session ? (
        <ScoreboardScreen
          headline={
            session.standings[0]
              ? `${session.standings[0].name} takes the night`
              : 'Nobody takes the night'
          }
          standings={session.standings.map((line) => ({
            playerId: line.playerId,
            name: line.name,
            color: line.color,
            score: line.total,
          }))}
          chrome={`GAME OVER · ${session.gamesPlayed.length} ${
            session.gamesPlayed.length === 1 ? 'GAME' : 'GAMES'
          } PLAYED`}
          roomCode={room.snapshot.code}
          isSessionFinal
          breakdown={session.gamesPlayed.map((id) => ({
            gameId: id,
            gameName: catalogueEntry(id)?.name ?? id,
            accent: catalogueEntry(id)?.accent ?? '#8A97AB',
          }))}
          perGame={Object.fromEntries(
            session.standings.map((line) => [line.playerId, line.perGame]),
          )}
          onPlayAgain={() => setShowFinal(false)}
          onNewRoom={() => void room.closeRoom()}
        />
      ) : room.snapshot && frame && room.snapshot.phase === 'in-game' ? (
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
          onShowFinal={() => setShowFinal(true)}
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
