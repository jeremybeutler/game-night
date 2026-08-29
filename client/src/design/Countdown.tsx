import { useEffect, useState } from 'react';
import type { TimerSpec } from '@gn/shared';
import { Mono } from './Mono';

export type TimerState = 'ok' | 'warn' | 'critical';

export const TIMER_OK = '#A8F39B';
export const TIMER_WARN = '#FC835E';

/**
 * One countdown for every timed phase in every game.
 *
 * The server sends an absolute deadline, never ticks, so this counts down
 * locally: a phone that misses traffic still shows the right number, and a
 * room of twelve phones costs nothing per second.
 */
export function useCountdown(timer: TimerSpec | null): {
  remainingMs: number;
  seconds: number;
  fraction: number;
  state: TimerState;
} {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!timer) return;
    // 100ms keeps the bar smooth without a rAF loop running on a TV all night.
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [timer]);

  if (!timer) {
    return { remainingMs: 0, seconds: 0, fraction: 0, state: 'ok' };
  }

  const remainingMs = Math.max(0, timer.endsAt - now);
  const seconds = Math.ceil(remainingMs / 1000);
  return {
    remainingMs,
    seconds,
    fraction: Math.max(0, Math.min(1, remainingMs / timer.durationMs)),
    // Grapefruit under ten seconds; the last three seconds also pulse.
    state: remainingMs <= 3_000 ? 'critical' : remainingMs <= 10_000 ? 'warn' : 'ok',
  };
}

export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface TimerBarProps {
  timer: TimerSpec | null;
  /** 16 on the host stage, 12 on phones — both from the mock. */
  height: number;
}

/**
 * The bar. Depletes left to right and never moves position: pinned to the
 * bottom edge of the host stage, pinned under the header on phones. In the
 * last three seconds the whole track goes grapefruit — full bleed — so the
 * room reads urgency from across it.
 */
export function TimerBar({ timer, height }: TimerBarProps) {
  const { fraction, state } = useCountdown(timer);
  if (!timer) return null;

  const color = state === 'ok' ? TIMER_OK : TIMER_WARN;

  return (
    <div
      style={{
        height,
        borderRadius: 99,
        background: state === 'critical' ? TIMER_WARN : 'rgba(251,251,251,.12)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${fraction * 100}%`,
          height: '100%',
          background: color,
          borderRadius: 99,
          transition: 'width 100ms linear',
        }}
      />
    </div>
  );
}

interface TimerNumeralProps {
  timer: TimerSpec | null;
  size: number;
}

/** The numeral. Pulses through the last three seconds, and only then. */
export function TimerNumeral({ timer, size }: TimerNumeralProps) {
  const { seconds, state } = useCountdown(timer);
  if (!timer) return null;

  return (
    <Mono
      size={size}
      weight={700}
      tracking={0}
      color={state === 'ok' ? TIMER_OK : TIMER_WARN}
      className={state === 'critical' ? 'gn-pulse' : undefined}
      style={{ flex: 'none' }}
    >
      {formatClock(seconds)}
    </Mono>
  );
}
