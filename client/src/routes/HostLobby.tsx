import QRCode from 'react-qr-code';
import {
  GAME_CATALOGUE,
  type GameId,
  type PublicPlayer,
  type RoomSnapshot,
} from '@gn/shared';
import { Brand } from '../design/Brand';
import { Mono } from '../design/Mono';
import { tilt } from '../design/wobble';
import { SoundToggle } from '../design/SoundToggle';

interface HostLobbyProps {
  snapshot: RoomSnapshot;
  joinUrl: string;
  displayUrl: string;
  connected: boolean;
  /** Ids the server will actually accept. Empty until game modes land. */
  availableModes: GameId[];
  onPick: (id: GameId) => void;
  /** Set when the host tapped a game that isn't built yet. */
  unavailableNotice: string | null;
  /** Opens the combined cross-game scoreboard. */
  onShowFinal: () => void;
}

/**
 * Host lobby. Two columns at 760px / 1fr, per the design: join panel and seat
 * grid on the left, game picker on the right.
 */
export function HostLobby({
  snapshot,
  joinUrl,
  displayUrl,
  connected,
  availableModes,
  onPick,
  unavailableNotice,
  onShowFinal,
}: HostLobbyProps) {
  const taken = snapshot.players.length;
  const played = snapshot.session.gamesPlayed.length;

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{ borderRadius: 28, background: '#020E1E' }}
    >
      {/* ---------------------------------------------------------- header */}
      <div
        className="flex flex-none items-center justify-between"
        style={{
          height: 120,
          padding: '0 56px',
          borderBottom: '1px solid rgba(251,251,251,.1)',
        }}
      >
        <Brand dot={40} word={34} />
        <div className="flex items-center" style={{ gap: 20 }}>
          <Mono size={24} color="var(--color-meta)">
            {snapshot.maxPlayers} SEATS · {taken} TAKEN
          </Mono>
          {/* The lobby is where people decide how loud this night is going to
              be, so both switches live here as well as in-game. */}
          {connected ? (
            <SoundToggle />
          ) : (
            <div
              className="flex items-center"
              style={{
                gap: 14,
                padding: '14px 26px',
                borderRadius: 99,
                background: 'rgba(251,251,251,.08)',
              }}
            >
              <div
                style={{ width: 14, height: 14, borderRadius: '50%', background: '#FC835E' }}
              />
              <Mono size={22} color="#FBFBFB">
                Reconnecting
              </Mono>
            </div>
          )}
        </div>
      </div>

      {/* ----------------------------------------------------------- body */}
      <div
        className="grid flex-1"
        style={{
          gridTemplateColumns: '760px 1fr',
          gap: 40,
          padding: '32px 56px 36px',
          boxSizing: 'border-box',
        }}
      >
        {/* ------------------------------------------- left: join + seats */}
        <div className="flex flex-col" style={{ gap: 32 }}>
          <div
            className="flex items-center"
            style={{
              background: '#11274C',
              borderRadius: 24,
              padding: '34px 40px',
              gap: 36,
            }}
          >
            <div className="flex flex-1 flex-col" style={{ gap: 14 }}>
              <Mono size={24} tracking={0.06} color="var(--color-pale)">
                Go to {displayUrl}
              </Mono>
              {/* Each letter sits at its own angle, hand-set rather than typeset.
                  A glyph this tall needs a wider swing than a panel to read. */}
              <div className="flex" style={{ gap: 4 }}>
                {snapshot.code.split('').map((char, i) => (
                  <span
                    key={`${char}-${i}`}
                    style={{
                      fontFamily: "'Space Mono', ui-monospace, monospace",
                      fontSize: 150,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      lineHeight: 0.9,
                      color: '#FBFBFB',
                      display: 'inline-block',
                      transformOrigin: '50% 90%',
                      transform: tilt(`code-${char}-${i}`, 2.8),
                    }}
                  >
                    {char}
                  </span>
                ))}
              </div>
              <Mono size={22} color="var(--color-meta)">
                Enter the code, pick a name
              </Mono>
            </div>

            {/* The mock had a QR placeholder; this is the real thing, with the
                code in the query string so a scan skips typing entirely. */}
            <div
              className="flex flex-none flex-col"
              style={{
                width: 200,
                height: 200,
                borderRadius: 20,
                background: '#FBFBFB',
                padding: 14,
                boxSizing: 'border-box',
              }}
            >
              <QRCode
                value={joinUrl}
                level="M"
                bgColor="#FBFBFB"
                fgColor="#020E1E"
                style={{ width: '100%', height: '100%' }}
              />
            </div>
          </div>

          <SeatGrid players={snapshot.players} maxPlayers={snapshot.maxPlayers} />
        </div>

        {/* ------------------------------------------------ right: games */}
        <div className="flex flex-col" style={{ gap: 28 }}>
          <div className="flex items-end justify-between" style={{ gap: 24 }}>
            <div style={{ fontSize: 52, fontWeight: 800, letterSpacing: '-0.03em' }}>
              {played === 0
                ? taken > 0
                  ? `Pick a game, ${snapshot.players[0]!.name}`
                  : 'Pick a game'
                : 'Pick another'}
            </div>
            {/* Only offered once there is something to total up. */}
            {played > 0 && (
              <button
                type="button"
                onClick={onShowFinal}
                style={{
                  padding: '16px 30px',
                  borderRadius: 99,
                  border: '3px solid rgba(251,251,251,.3)',
                  fontSize: 26,
                  fontWeight: 700,
                  color: '#FBFBFB',
                  flex: 'none',
                }}
              >
                Final scores
              </button>
            )}
          </div>

          {played > 0 && (
            <div className="flex flex-wrap items-center" style={{ gap: 12 }}>
              <Mono size={20} color="var(--color-meta)">
                {played} {played === 1 ? 'game' : 'games'} in
              </Mono>
              {snapshot.session.standings.slice(0, 6).map((line, i) => (
                <div
                  key={line.playerId}
                  className="flex items-center"
                  style={{
                    gap: 10,
                    padding: '10px 18px',
                    borderRadius: 99,
                    background: i === 0 ? 'rgba(168,243,155,.16)' : 'rgba(251,251,251,.06)',
                  }}
                >
                  <div
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      background: line.color,
                    }}
                  />
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 600,
                      color: i === 0 ? '#FBFBFB' : '#8A97AB',
                    }}
                  >
                    {line.name} {line.total}
                  </div>
                </div>
              ))}
            </div>
          )}

          {unavailableNotice && (
            <Mono size={20} tracking={0.06} color="#FC835E">
              {unavailableNotice}
            </Mono>
          )}

          <div className="flex flex-1 flex-col" style={{ gap: 24 }}>
            {GAME_CATALOGUE.map((game) => (
              <GameCard
                key={game.id}
                game={game}
                available={availableModes.includes(game.id)}
                onPick={() => onPick(game.id)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ seats */

function SeatGrid({
  players,
  maxPlayers,
}: {
  players: PublicPlayer[];
  maxPlayers: number;
}) {
  // The design shows a 2-column grid of 10 rows; the room caps at 12, so we
  // render every seat and let the panel scroll only in the extreme case.
  const empties = Math.max(0, maxPlayers - players.length);

  return (
    <div
      className="flex flex-1 flex-col"
      style={{
        background: '#0A1524',
        borderRadius: 24,
        padding: '28px 40px',
        gap: 20,
      }}
    >
      <Mono size={24} color="var(--color-meta)">
        In the room
      </Mono>
      <div
        className="grid"
        style={{
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: '18px 24px',
          alignContent: 'start',
        }}
      >
        {players.map((player) => (
          <div
            key={player.id}
            className="gn-pop flex items-center"
            style={{
              gap: 16,
              opacity: player.connected ? 1 : 0.45,
              transform: tilt(player.id),
            }}
          >
            <div
              className="flex flex-none items-center justify-center"
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: player.color,
                color: '#020E1E',
                fontSize: 26,
                fontWeight: 800,
              }}
            >
              {player.name.slice(0, 1).toUpperCase()}
            </div>
            <div
              className="truncate"
              style={{ fontSize: 34, fontWeight: 600 }}
              title={player.name}
            >
              {player.name}
            </div>
          </div>
        ))}

        {Array.from({ length: empties }, (_, i) => (
          <div
            key={`empty-${i}`}
            className="flex items-center"
            style={{ gap: 16, opacity: 0.4 }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                border: '3px dashed rgba(251,251,251,.4)',
                boxSizing: 'border-box',
              }}
            />
            <Mono size={26} color="var(--color-meta)" tracking={0.04}>
              Empty seat
            </Mono>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ cards */

function GameCard({
  game,
  available,
  onPick,
}: {
  game: (typeof GAME_CATALOGUE)[number];
  available: boolean;
  onPick: () => void;
}) {
  const ink = game.accentIsLight ? '#020E1E' : '#FBFBFB';
  const pill = game.accentIsLight ? 'rgba(2,14,30,.16)' : 'rgba(251,251,251,.18)';

  return (
    <button
      type="button"
      onClick={onPick}
      className="flex flex-1 items-center justify-between text-left transition"
      style={{
        borderRadius: 24,
        background: game.accent,
        color: ink,
        padding: '30px 40px',
        gap: 32,
        // Unbuilt modes stay fully designed but visibly inert.
        opacity: available ? 1 : 0.55,
      }}
    >
      <div className="flex flex-col" style={{ gap: 12 }}>
        {/* The riff sits on the title's baseline at a smaller size, so the
            72px name still reads from across the room. */}
        <div className="flex items-baseline" style={{ gap: 14 }}>
          <div
            style={{
              fontSize: 72,
              fontWeight: 900,
              letterSpacing: '-0.035em',
              lineHeight: 1,
            }}
          >
            {game.name}
          </div>
          {game.basedOn && (
            <div style={{ fontSize: 32, fontWeight: 600, opacity: 0.55 }}>
              ({game.basedOn})
            </div>
          )}
        </div>
        <div style={{ fontSize: 28, fontWeight: 500, maxWidth: 620 }}>
          {game.tagline}
        </div>
        {game.notice && (
          <div
            className="flex items-center self-start"
            style={{
              gap: 12,
              padding: '10px 20px',
              borderRadius: 99,
              background: '#FBFBFB',
              color: '#020E1E',
              marginTop: 2,
            }}
          >
            <div
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: game.accent,
              }}
            />
            <Mono size={18}>{game.notice}</Mono>
          </div>
        )}
      </div>
      <div
        className="flex-none"
        style={{ padding: '16px 26px', borderRadius: 99, background: pill }}
      >
        <Mono size={22}>{available ? game.meta : 'COMING SOON'}</Mono>
      </div>
    </button>
  );
}
