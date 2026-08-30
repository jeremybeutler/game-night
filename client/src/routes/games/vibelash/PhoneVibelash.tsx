import { useEffect, useState } from 'react';
import type { PhoneView } from '@gn/shared';
import { Mono } from '../../../design/Mono';
import { audio } from '../../../lib/audio';
import { haptics } from '../../../lib/haptics';

/* ------------------------------------------------------------------ write */

export function PhoneVibelashWrite({
  view,
  accent,
  onSend,
}: {
  view: Extract<PhoneView, { kind: 'vibelash.write' }>;
  accent: string;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);

  // A new prompt means a new answer — clear the box rather than carrying the
  // previous round's text over.
  useEffect(() => {
    setText('');
    setSent(false);
  }, [view.prompt]);

  const send = (): void => {
    const trimmed = text.trim();
    if (!trimmed || sent) return;
    setSent(true);
    audio.play('submit');
    haptics.buzz('commit');
    onSend(trimmed);
  };

  return (
    <div className="flex flex-1 flex-col" style={{ padding: '12px 24px 24px', gap: 20 }}>
      <div
        style={{
          fontSize: 28,
          fontWeight: 800,
          letterSpacing: '-0.02em',
          lineHeight: 1.2,
          textWrap: 'pretty',
        }}
      >
        {view.prompt}
      </div>

      <div
        className="flex flex-1 flex-col justify-between"
        style={{
          borderRadius: 20,
          background: '#11274C',
          border: `2px solid ${accent}`,
          boxSizing: 'border-box',
          padding: 22,
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, view.maxLength))}
          maxLength={view.maxLength}
          disabled={sent}
          autoFocus
          placeholder="Say the worst thing."
          aria-label="Your answer"
          className="flex-1 resize-none bg-transparent outline-none placeholder:text-[#8A97AB]"
          style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.35, color: '#FBFBFB' }}
        />
        <Mono
          size={13}
          color="var(--color-meta)"
          style={{ textAlign: 'right' }}
        >
          {text.length} / {view.maxLength}
        </Mono>
      </div>

      <button
        type="button"
        onClick={send}
        disabled={!text.trim() || sent}
        style={{
          height: 76,
          borderRadius: 99,
          background: accent,
          color: '#020E1E',
          fontSize: 24,
          fontWeight: 800,
        }}
        className="flex items-center justify-center transition disabled:opacity-40"
      >
        {sent ? 'Sent' : 'Send it'}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------- vote */

export function PhoneVibelashVote({
  view,
  accent,
  onVote,
}: {
  view: Extract<PhoneView, { kind: 'vibelash.vote' }>;
  accent: string;
  onVote: (slot: 'A' | 'B') => void;
}) {
  return (
    <div className="flex flex-1 flex-col" style={{ padding: '12px 24px 24px', gap: 16 }}>
      <div
        style={{ fontSize: 17, fontWeight: 600, color: '#BADBFF', lineHeight: 1.35 }}
      >
        {view.spectating
          ? 'This one’s yours. Sit tight and let them decide.'
          : view.votedSlot
            ? 'Locked in. Watch the big screen.'
            : 'Pick the one that ruined you.'}
      </div>

      {view.answers.map((answer) => {
        const chosen = view.votedSlot === answer.slot;
        // Authors see their own matchup but cannot vote in it.
        const disabled = view.spectating || view.votedSlot !== null;
        return (
          <button
            key={answer.slot}
            type="button"
            onClick={() => {
              audio.play('lock');
              haptics.buzz('commit');
              onVote(answer.slot);
            }}
            disabled={disabled}
            className="relative flex flex-1 flex-col justify-center overflow-hidden text-left transition active:scale-[.98]"
            style={{
              borderRadius: 24,
              background: '#11274C',
              border: `3px solid ${chosen ? accent : 'rgba(251,251,251,.18)'}`,
              boxSizing: 'border-box',
              padding: 26,
              gap: 16,
              opacity: view.spectating || (view.votedSlot && !chosen) ? 0.45 : 1,
            }}
          >
            {chosen && <span className="gn-shine" />}
            <Mono size={15} tracking={0.06} color={accent}>
              {answer.slot}
            </Mono>
            <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.25 }}>
              “{answer.text}”
            </div>
          </button>
        );
      })}
    </div>
  );
}
