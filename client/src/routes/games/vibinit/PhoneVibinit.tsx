import type { PhoneView, TimerSpec } from '@gn/shared';
import { Mono } from '../../../design/Mono';
import { useCountdown } from '../../../design/Countdown';
import { audio } from '../../../lib/audio';
import { haptics } from '../../../lib/haptics';

/**
 * P5 / P6 — the Vibin' It prompt screen.
 *
 * THIS COMPONENT RENDERS BOTH THE REAL PROMPT AND THE FAKER'S PROMPT.
 *
 * There is no `isFaker` prop, because the server never sends one: the phone
 * view is `{ kind, actionLabel, prompt }` and nothing else. Every dimension,
 * colour, border, padding and string on this screen is a constant — the only
 * value that varies between two players is `view.prompt`, and it is dropped
 * into a fixed-size container with fixed type.
 *
 * Specifically, and deliberately:
 *   - no conditional className, style, or branch anywhere below;
 *   - no auto-fitting or shrink-to-fit type, which would make a short Faker
 *     prompt render larger than a long real one and give the game away;
 *   - the prompt card is `flex:1` with centred content, so its height is set
 *     by the layout rather than by the text;
 *   - `text-wrap: pretty` is applied unconditionally, so line breaking is the
 *     same algorithm for both strings.
 *
 * The guarantee is enforced by an automated structural-equality assertion in
 * `scripts/game.smoke.ts`, which captures the Faker's frame and a sleuth's
 * frame in the same phase and fails if anything except `prompt` differs.
 */
export function PhoneVibinitPrompt({
  view,
  accent,
  timer,
  showCue,
}: {
  view: Extract<PhoneView, { kind: 'vibinit.prompt' }>;
  accent: string;
  timer: TimerSpec | null;
  /** True during the starting-gun phase. Identical for every player. */
  showCue: boolean;
}) {
  const { seconds } = useCountdown(timer);

  return (
    <div className="flex flex-1 flex-col" style={{ padding: '0 24px 28px', gap: 20 }}>
      <div
        className="flex items-center justify-between"
        style={{
          borderRadius: 20,
          background: accent,
          color: '#FBFBFB',
          padding: '20px 24px',
        }}
      >
        <Mono size={20} tracking={0.06} weight={700}>
          {view.actionLabel}
        </Mono>
        <Mono size={44} weight={700} tracking={0}>
          {showCue ? Math.max(0, Math.min(3, seconds)) : '·'}
        </Mono>
      </div>

      <div
        className="flex flex-1 flex-col justify-center"
        style={{
          borderRadius: 24,
          background: '#11274C',
          border: `3px solid ${accent}`,
          boxSizing: 'border-box',
          padding: 28,
          gap: 20,
        }}
      >
        <Mono size={14} tracking={0.06} color="var(--color-pale)">
          Your prompt
        </Mono>
        <div
          style={{
            fontSize: 34,
            fontWeight: 800,
            letterSpacing: '-0.025em',
            lineHeight: 1.15,
            textWrap: 'pretty',
          }}
        >
          {view.prompt}
        </div>
      </div>

      <div
        className="flex flex-col"
        style={{
          borderRadius: 20,
          background: 'rgba(251,251,251,.06)',
          padding: '22px 24px',
          gap: 10,
        }}
      >
        <Mono size={14} tracking={0.06} color="var(--color-meta)">
          Then
        </Mono>
        <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.25 }}>
          Look up. Act when the TV hits zero.
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- discuss */

/** P7 — nothing to tap, on purpose. */
export function PhoneVibinitDiscuss({ timer }: { timer: TimerSpec | null }) {
  const { seconds, state } = useCountdown(timer);
  const mm = Math.floor(seconds / 60);
  const ss = (seconds % 60).toString().padStart(2, '0');

  return (
    <div
      className="flex flex-1 flex-col items-center justify-center text-center"
      style={{ padding: '24px 24px 32px', gap: 24 }}
    >
      <Mono
        size={96}
        weight={700}
        tracking={0}
        color="#FC835E"
        className={state === 'critical' ? 'gn-pulse' : undefined}
      >
        {mm}:{ss}
      </Mono>
      <div
        style={{
          fontSize: 34,
          fontWeight: 800,
          letterSpacing: '-0.02em',
          lineHeight: 1.15,
        }}
      >
        Talk it out
      </div>
      <div style={{ fontSize: 17, lineHeight: 1.5, color: '#8A97AB', maxWidth: 260 }}>
        Nothing to tap yet. Look at people, not at this.
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- vote */

/** P8 — every player as a tap target; your own name is disabled. */
export function PhoneVibinitVote({
  view,
  accent,
  onVote,
}: {
  view: Extract<PhoneView, { kind: 'vibinit.vote' }>;
  accent: string;
  onVote: (targetId: string) => void;
}) {
  return (
    <div className="flex flex-1 flex-col" style={{ padding: '4px 24px 24px', gap: 10 }}>
      {view.candidates.map((candidate) => {
        const isSelf = candidate.id === view.selfId;
        const chosen = view.votedFor === candidate.id;
        return (
          <button
            key={candidate.id}
            type="button"
            disabled={isSelf || view.votedFor !== null}
            onClick={() => {
              audio.play('lock');
              haptics.buzz('commit');
              onVote(candidate.id);
            }}
            className="flex flex-1 items-center text-left transition active:scale-[.98]"
            style={{
              borderRadius: 18,
              background: chosen ? accent : '#11274C',
              border: `2px solid ${chosen ? accent : 'rgba(251,251,251,.16)'}`,
              boxSizing: 'border-box',
              padding: '0 20px',
              gap: 16,
              opacity: isSelf ? 0.45 : view.votedFor && !chosen ? 0.5 : 1,
            }}
          >
            <div
              className="flex flex-none items-center justify-center"
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: candidate.color,
                color: '#020E1E',
                fontSize: 20,
                fontWeight: 800,
              }}
            >
              {candidate.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="flex-1 truncate" style={{ fontSize: 23, fontWeight: 700 }}>
              {candidate.name}
            </div>
            {isSelf && (
              <Mono size={13} tracking={0.06} color="var(--color-meta)">
                That’s you
              </Mono>
            )}
          </button>
        );
      })}
    </div>
  );
}
