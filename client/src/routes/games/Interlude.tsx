import type { HostView, TimerSpec } from '@gn/shared';
import { Mono } from '../../design/Mono';
import { useCountdown } from '../../design/Countdown';

/**
 * The beat between rounds, shared by all three games.
 *
 * No timer bar: like the reveal screens, this is something to read rather than
 * a deadline to race, so it counts down in words instead. The running scores
 * sit underneath — a pause the room is going to spend looking at the screen
 * anyway may as well tell them where they stand.
 */
export function Interlude({
  view,
  accent,
  timer,
}: {
  view: Extract<HostView, { kind: 'interlude' }>;
  accent: string;
  timer: TimerSpec | null;
}) {
  const { seconds } = useCountdown(timer);

  return (
    <div
      className="flex flex-1 flex-col items-center justify-center"
      style={{ gap: 40, padding: '0 96px' }}
    >
      <Mono size={36} tracking={0.1} color={accent}>
        {view.sub}
      </Mono>

      <div
        className="text-center"
        style={{
          fontSize: 140,
          fontWeight: 900,
          letterSpacing: '-0.045em',
          lineHeight: 1,
        }}
      >
        {view.title}
      </div>

      <Mono size={32} color="var(--color-meta)">
        {timer ? `Starts in ${Math.max(1, seconds)}…` : 'Starting…'}
      </Mono>

      {view.scores.length > 0 && (
        <div
          className="flex flex-wrap items-center justify-center"
          style={{ gap: 14, maxWidth: 1500 }}
        >
          {view.scores.map((line, i) => (
            <div
              key={line.playerId}
              className="flex items-center"
              style={{
                gap: 12,
                padding: '14px 26px',
                borderRadius: 99,
                background: i === 0 ? 'rgba(168,243,155,.16)' : 'rgba(251,251,251,.06)',
              }}
            >
              <div
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  background: line.color,
                }}
              />
              <div
                style={{
                  fontSize: 30,
                  fontWeight: 600,
                  color: i === 0 ? '#FBFBFB' : '#8A97AB',
                }}
              >
                {line.name} {line.score}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
