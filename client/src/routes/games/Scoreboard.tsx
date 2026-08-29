import type { ScoreLine } from '@gn/shared';
import { Brand } from '../../design/Brand';
import { Mono } from '../../design/Mono';
import { Confetti } from '../../design/Confetti';
import { tilt } from '../../design/wobble';

interface ScoreboardScreenProps {
  headline: string;
  standings: ScoreLine[];
  chrome: string;
  roomCode: string;
  isSessionFinal: boolean;
  /** Games played this session, in order. Only set on the session board. */
  breakdown?: Array<{ gameId: string; gameName: string; accent: string }>;
  /** playerId -> gameId -> points, so the board can show where points came from. */
  perGame?: Record<string, Record<string, number>>;
  onPlayAgain?: () => void;
  onNewRoom?: () => void;
}

/**
 * The podium. Used at the end of every game and again for the combined session
 * result, because a scoreboard is scoreboard-shaped whichever game filled it —
 * this is the shared chrome the accent rule talks about.
 *
 * Podium order is 2nd / 1st / 3rd left to right, as designed, with heights
 * 280 / 400 / 220.
 */
export function ScoreboardScreen({
  headline,
  standings,
  chrome,
  roomCode,
  isSessionFinal,
  breakdown,
  perGame,
  onPlayAgain,
  onNewRoom,
}: ScoreboardScreenProps) {
  const [first, second, third] = standings;
  const rest = standings.slice(3);

  return (
    <div
      className="gn-grain relative flex h-full w-full flex-col overflow-hidden"
      style={{
        borderRadius: 28,
        background: 'radial-gradient(120% 100% at 50% 0%, #11274C 0%, #020E1E 62%)',
      }}
    >
      <Confetti />
      <div
        className="flex flex-none items-center justify-between"
        style={{ height: 110, padding: '0 56px' }}
      >
        <div className="flex items-center" style={{ gap: 22 }}>
          <Brand dot={40} />
          <Mono size={24} color="var(--color-meta)">
            {chrome}
          </Mono>
        </div>
        <Mono
          size={24}
          tracking={0.16}
          style={{
            padding: '14px 28px',
            borderRadius: 99,
            background: 'rgba(251,251,251,.08)',
            border: '1px solid rgba(251,251,251,.16)',
          }}
        >
          Room {roomCode}
        </Mono>
      </div>

      <div
        className="grid flex-1"
        style={{
          gridTemplateColumns: '1fr 620px',
          gap: 48,
          padding: '12px 72px 56px',
          boxSizing: 'border-box',
        }}
      >
        <div className="flex flex-col" style={{ gap: 36 }}>
          <div
            style={{
              fontSize: 96,
              fontWeight: 900,
              letterSpacing: '-0.04em',
              lineHeight: 1,
            }}
          >
            {headline}
          </div>

          <div
            className="grid flex-1 items-end"
            style={{ gridTemplateColumns: '1fr 1.15fr 1fr', gap: 24 }}
          >
            <Plinth line={second} rank={2} height={280} />
            <Plinth line={first} rank={1} height={400} winner />
            <Plinth line={third} rank={3} height={220} />
          </div>
        </div>

        <div
          className="flex flex-col"
          style={{
            background: '#0A1524',
            borderRadius: 24,
            padding: '36px 40px',
            gap: 22,
          }}
        >
          <Mono size={24} color="var(--color-meta)">
            Everyone else
          </Mono>

          {/* Which games fed this total. One dot per game, in its own accent,
              so the room can see at a glance what was played. */}
          {breakdown && breakdown.length > 0 && (
            <div className="flex flex-wrap items-center" style={{ gap: 10 }}>
              {breakdown.map((game) => (
                <div
                  key={game.gameId}
                  className="flex items-center"
                  style={{
                    gap: 8,
                    padding: '8px 16px',
                    borderRadius: 99,
                    background: 'rgba(251,251,251,.06)',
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
                  <Mono size={18} tracking={0.04} color="var(--color-pale)">
                    {game.gameName}
                  </Mono>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-1 flex-col" style={{ gap: 14 }}>
            {rest.length === 0 && (
              <Mono size={26} color="var(--color-meta)" tracking={0.04}>
                That’s everyone
              </Mono>
            )}
            {rest.map((line, i) => (
              <div key={line.playerId} className="flex items-center" style={{ gap: 20 }}>
                <Mono size={32} color="var(--color-meta)" style={{ width: 52 }}>
                  {i + 4}
                </Mono>
                <div
                  className="flex flex-none items-center justify-center"
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    background: line.color,
                    color: '#020E1E',
                    fontSize: 24,
                    fontWeight: 800,
                  }}
                >
                  {line.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="flex-1 truncate" style={{ fontSize: 36, fontWeight: 600 }}>
                  {line.name}
                </div>
                <div className="flex flex-col items-end">
                  <Mono size={32} color="var(--color-pale)">
                    {line.score}
                  </Mono>
                  {breakdown && perGame?.[line.playerId] && (
                    <div className="flex" style={{ gap: 6 }}>
                      {breakdown.map((game) => (
                        <Mono
                          key={game.gameId}
                          size={15}
                          tracking={0.02}
                          color={game.accent}
                        >
                          {perGame[line.playerId]?.[game.gameId] ?? 0}
                        </Mono>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {isSessionFinal && (
            <div className="flex" style={{ gap: 16 }}>
              <button
                type="button"
                onClick={onPlayAgain}
                style={{
                  flex: 1,
                  padding: 26,
                  borderRadius: 99,
                  background: '#FBFBFB',
                  color: '#020E1E',
                  fontSize: 32,
                  fontWeight: 800,
                }}
              >
                Play again
              </button>
              <button
                type="button"
                onClick={onNewRoom}
                style={{
                  flex: 1,
                  padding: 26,
                  borderRadius: 99,
                  border: '3px solid rgba(251,251,251,.3)',
                  fontSize: 32,
                  fontWeight: 700,
                  color: '#FBFBFB',
                }}
              >
                New room
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Plinth({
  line,
  rank,
  height,
  winner = false,
}: {
  line: ScoreLine | undefined;
  rank: number;
  height: number;
  winner?: boolean;
}) {
  if (!line) return <div />;

  return (
    <div
      className="gn-rise flex flex-col items-center"
      style={{ gap: 20, animationDelay: `${(4 - rank) * 0.14}s` }}
    >
      <div
        className="flex items-center justify-center"
        style={{
          width: winner ? 150 : 120,
          height: winner ? 150 : 120,
          borderRadius: '50%',
          background: line.color,
          color: '#020E1E',
          fontSize: winner ? 66 : 54,
          fontWeight: 800,
        }}
      >
        {line.name.slice(0, 1).toUpperCase()}
      </div>
      {/*
        `minHeight`, not `height`. The design's 220px third-place plinth holds
        its rank, name and score with about ten pixels to spare, so anything
        that nudges the type — a five-figure score, a long name, or the
        fallback font rendering while Space Mono loads — pushed the text out
        through the bottom of the box. A minimum keeps the designed podium
        proportions when the content fits and lets the plinth grow when it
        doesn't; since the row is bottom-aligned, it grows upward, which is
        what a podium should do anyway.
      */}
      <div
        className="gn-sticker flex w-full flex-col items-center"
        style={{
          transform: tilt(`plinth-${rank}`, 0.5),
          background: winner ? line.color : '#11274C',
          color: winner ? '#020E1E' : '#FBFBFB',
          borderRadius: '20px 20px 0 0',
          minHeight: height,
          paddingTop: winner ? 36 : 32,
          paddingBottom: winner ? 28 : 24,
          boxSizing: 'border-box',
          gap: winner ? 12 : 10,
        }}
      >
        {/* Explicit line heights so the box maths is deterministic rather than
            dependent on whichever font actually rendered. */}
        <Mono
          size={winner ? 72 : 56}
          weight={700}
          color={winner ? undefined : '#8A97AB'}
          style={{ lineHeight: 1 }}
        >
          {rank}
        </Mono>
        <div
          className="max-w-full truncate px-4"
          style={{
            fontSize: winner ? 58 : 44,
            fontWeight: winner ? 900 : 800,
            letterSpacing: winner ? '-0.02em' : undefined,
            lineHeight: 1.1,
          }}
        >
          {line.name}
        </div>
        <Mono
          size={winner ? 38 : 32}
          weight={winner ? 700 : 400}
          color={winner ? undefined : '#BADBFF'}
          style={{ lineHeight: 1 }}
        >
          {line.score}
        </Mono>
      </div>
    </div>
  );
}
