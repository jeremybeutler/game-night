import type { ReactNode } from 'react';
import type { TimerSpec } from '@gn/shared';
import { Mono } from './Mono';
import { TimerBar, TimerNumeral } from './Countdown';

interface HostShellProps {
  accent: string;
  gameName: string;
  /** The Space Mono status line, e.g. "ROUND 2 OF 3 · MATCHUP 1 OF 4". */
  chrome: string;
  roomCode: string;
  timer: TimerSpec | null;
  /** Scoreboard rail, vote counter — whatever sits left of the numeral. */
  footerLeft?: ReactNode;
  footerHeight?: number;
  children: ReactNode;
}

/**
 * The chrome every host game screen shares.
 *
 * Per the accent rule, the ONLY accented thing here is the game badge. Header,
 * room pill, sound pill, timer and scoreboard are identical across all three
 * modes, which is what makes the games feel like one product rather than three.
 */
export function HostShell({
  accent,
  gameName,
  chrome,
  roomCode,
  timer,
  footerLeft,
  footerHeight = 130,
  children,
}: HostShellProps) {
  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{ borderRadius: 28, background: '#020E1E' }}
    >
      <div
        className="flex flex-none items-center justify-between"
        style={{ height: 110, padding: '0 56px' }}
      >
        <div className="flex items-center" style={{ gap: 24 }}>
          <div
            style={{
              padding: '14px 28px',
              borderRadius: 99,
              background: accent,
              color: '#020E1E',
              fontSize: 28,
              fontWeight: 800,
            }}
          >
            {gameName}
          </div>
          <Mono size={24} color="var(--color-meta)">
            {chrome}
          </Mono>
        </div>
        <div className="flex items-center" style={{ gap: 20 }}>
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
          <div
            className="flex items-center"
            style={{
              gap: 12,
              padding: '14px 24px',
              borderRadius: 99,
              background: 'rgba(251,251,251,.08)',
            }}
          >
            <div
              style={{ width: 14, height: 14, borderRadius: '50%', background: '#A8F39B' }}
            />
            <Mono size={22}>Sound on</Mono>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">{children}</div>

      {(timer || footerLeft) && (
        <div
          className="flex flex-none flex-col justify-end"
          style={{
            height: footerHeight,
            padding: '0 56px 40px',
            boxSizing: 'border-box',
            gap: 20,
          }}
        >
          <div className="flex items-end justify-between" style={{ gap: 32 }}>
            <div className="min-w-0">{footerLeft}</div>
            <TimerNumeral timer={timer} size={44} />
          </div>
          <TimerBar timer={timer} height={16} />
        </div>
      )}
    </div>
  );
}
