import type { PublicPlayer, RoomSnapshot } from '@gn/shared';
import { Mono } from '../design/Mono';

interface PhoneWaitingProps {
  snapshot: RoomSnapshot;
  self: PublicPlayer;
  connected: boolean;
  reconnected: boolean;
  onLeave: () => void;
}

/** P2 — Waiting. The screen a player should read once and then put down. */
export function PhoneWaiting({
  snapshot,
  self,
  connected,
  reconnected,
  onLeave,
}: PhoneWaitingProps) {
  return (
    <div
      className="flex flex-1 flex-col"
      style={{ padding: '56px 24px 32px', gap: 28, background: '#020E1E' }}
    >
      {/* --------------------------------------------------------- header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center" style={{ gap: 12 }}>
          <div
            className="flex items-center justify-center"
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              background: self.color,
              color: '#020E1E',
              fontSize: 18,
              fontWeight: 800,
            }}
          >
            {self.name.slice(0, 1).toUpperCase()}
          </div>
          <div style={{ fontSize: 19, fontWeight: 700 }}>{self.name}</div>
        </div>
        <Mono
          size={13}
          tracking={0.12}
          color="var(--color-pale)"
          style={{
            padding: '8px 14px',
            borderRadius: 99,
            background: 'rgba(251,251,251,.08)',
          }}
        >
          {snapshot.code}
        </Mono>
      </div>

      {/* ----------------------------------------------------------- body */}
      <div
        className="flex flex-1 flex-col items-center justify-center text-center"
        style={{ gap: 28 }}
      >
        <div className="flex" style={{ gap: 12 }}>
          {['#FC835E', '#256CFA', '#A8F39B'].map((color, i) => (
            <div
              key={color}
              className="gn-pulse"
              style={{
                width: 20,
                height: 20,
                borderRadius: '50%',
                background: color,
                animationDelay: `${i * 0.2}s`,
                // Frozen mid-pulse while offline: a still dot reads as "stuck",
                // which is exactly what the connection is.
                animationPlayState: connected ? 'running' : 'paused',
              }}
            />
          ))}
        </div>

        <div
          style={{
            fontSize: 34,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            lineHeight: 1.15,
          }}
        >
          {connected ? 'You’re in. Put the phone down.' : 'Hang on — reconnecting.'}
        </div>

        <div
          style={{
            fontSize: 17,
            lineHeight: 1.5,
            color: '#8A97AB',
            maxWidth: 280,
          }}
        >
          {connected
            ? 'Watch the big screen. We’ll buzz you when it’s your turn.'
            : 'Your seat is being held. This usually sorts itself out.'}
        </div>

        {reconnected && connected && (
          <Mono size={13} tracking={0.06} color="#A8F39B">
            Welcome back — we saved your spot
          </Mono>
        )}
      </div>

      {/* --------------------------------------------------------- roster */}
      <div
        className="flex flex-col"
        style={{ background: '#11274C', borderRadius: 20, padding: 22, gap: 14 }}
      >
        <Mono size={13} tracking={0.06} color="var(--color-meta)">
          In the room · {snapshot.players.length}
        </Mono>
        <div className="flex flex-wrap" style={{ gap: 8 }}>
          {snapshot.players.map((player) => (
            <div
              key={player.id}
              style={{
                fontSize: 16,
                fontWeight: 600,
                padding: '10px 16px',
                borderRadius: 99,
                background:
                  player.id === self.id
                    ? 'rgba(251,251,251,.22)'
                    : 'rgba(251,251,251,.08)',
                opacity: player.connected ? 1 : 0.4,
              }}
            >
              {player.name}
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onLeave}
        style={{ fontSize: 15, color: '#8A97AB', padding: '4px 0' }}
      >
        Leave room
      </button>
    </div>
  );
}
