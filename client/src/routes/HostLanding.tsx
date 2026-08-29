import { Brand } from '../design/Brand';
import { Mono } from '../design/Mono';
import type { WakeState } from '../hooks/useServerWake';

interface HostLandingProps {
  onStart: () => void;
  busy: boolean;
  connected: boolean;
  wake: WakeState;
  /** Shown after a room this host was running turned out to be gone. */
  roomEnded: boolean;
}

/**
 * Host landing, at design size. Values are lifted straight from the mock
 * because `HostStage` guarantees a 1920 × 1080 canvas.
 */
export function HostLanding({
  onStart,
  busy,
  connected,
  wake,
  roomEnded,
}: HostLandingProps) {
  const label = busy
    ? 'Starting…'
    : wake === 'waking'
      ? 'Waking up…'
      : connected
        ? 'Start a room'
        : 'Connecting…';

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden"
      style={{
        gap: 64,
        borderRadius: 28,
        background:
          'radial-gradient(120% 100% at 50% 0%, #11274C 0%, #020E1E 62%)',
      }}
    >
      <Brand dot={120} />

      <div
        style={{
          fontSize: 200,
          fontWeight: 900,
          letterSpacing: '-0.05em',
          lineHeight: 0.9,
          textAlign: 'center',
        }}
      >
        Game night
      </div>

      <Mono size={34} tracking={0.06} color="var(--color-pale)">
        Three games · up to 12 phones · zero rules to read
      </Mono>

      <div className="flex" style={{ gap: 28, marginTop: 24 }}>
        <button
          type="button"
          onClick={onStart}
          disabled={busy || !connected}
          style={{
            padding: '34px 68px',
            borderRadius: 99,
            background: '#FBFBFB',
            color: '#020E1E',
            fontSize: 44,
            fontWeight: 800,
          }}
          className="transition disabled:cursor-not-allowed disabled:opacity-45"
        >
          {label}
        </button>
        <button
          type="button"
          style={{
            padding: '34px 68px',
            borderRadius: 99,
            border: '3px solid rgba(251,251,251,.35)',
            fontSize: 44,
            fontWeight: 700,
            color: '#FBFBFB',
          }}
        >
          How to play
        </button>
      </div>

      {/* Cold-start and dead-room messaging, in the stage's own voice rather
          than a banner bolted on top of the design. */}
      {(wake === 'waking' || wake === 'unreachable' || roomEnded) && (
        <div style={{ position: 'absolute', bottom: 150, textAlign: 'center' }}>
          <Mono
            size={24}
            tracking={0.06}
            color={wake === 'unreachable' ? '#FC835E' : 'var(--color-meta)'}
          >
            {wake === 'unreachable'
              ? "Can't reach the server — try reloading in a minute"
              : wake === 'waking'
                ? 'Waking the server up · first load takes up to a minute'
                : 'That room has ended · start a new one'}
          </Mono>
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          bottom: 52,
          right: 56,
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          padding: '18px 30px',
          borderRadius: 99,
          background: 'rgba(251,251,251,.08)',
          border: '1px solid rgba(251,251,251,.16)',
        }}
      >
        <div
          style={{
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: connected ? '#A8F39B' : '#FC835E',
          }}
        />
        <Mono size={24} color="#FBFBFB">
          {connected ? 'SOUND ON' : 'OFFLINE'}
        </Mono>
      </div>
    </div>
  );
}
