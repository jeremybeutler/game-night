import type { ReactNode } from 'react';
import type { TimerSpec } from '@gn/shared';
import { Mono } from './Mono';
import { TimerBar, TimerNumeral } from './Countdown';

interface PhoneShellProps {
  accent: string;
  gameName: string;
  chrome: string;
  timer: TimerSpec | null;
  /** Left of the numeral, e.g. "Time to write" / "Vote now". */
  timerLabel?: string;
  children: ReactNode;
}

/**
 * Phone chrome for every in-game screen: game name in accent, status line, and
 * the same timer treatment as the host — pinned under the header, never moving.
 */
export function PhoneShell({
  accent,
  gameName,
  chrome,
  timer,
  timerLabel,
  children,
}: PhoneShellProps) {
  return (
    <div className="flex flex-1 flex-col" style={{ background: '#020E1E' }}>
      <div
        className="flex flex-none items-center justify-between"
        style={{ padding: '52px 24px 18px' }}
      >
        <div style={{ fontSize: 17, fontWeight: 800, color: accent }}>{gameName}</div>
        <Mono size={13} color="var(--color-meta)">
          {chrome}
        </Mono>
      </div>

      {timer && (
        <div
          className="flex flex-none flex-col"
          style={{ padding: '0 24px 18px', gap: 10 }}
        >
          <div className="flex items-center justify-between">
            <Mono size={13} tracking={0.06} color="var(--color-meta)">
              {timerLabel ?? ''}
            </Mono>
            <TimerNumeral timer={timer} size={26} />
          </div>
          <TimerBar timer={timer} height={12} />
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
