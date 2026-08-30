import { useEffect, useState } from 'react';
import type { PhoneView } from '@gn/shared';
import { Mono } from '../../../design/Mono';
import { audio } from '../../../lib/audio';
import { haptics } from '../../../lib/haptics';

const SLOTS = ['A', 'B', 'C'] as const;

/* ---------------------------------------------------------------- collect */

/**
 * P9 — write a question about yourself.
 *
 * The mock designs a single question form; two are required. Rather than
 * stacking two forms and doubling the scroll, this is the same designed form
 * shown twice with a "1 of 2 / 2 of 2" step indicator in the header slot —
 * every field, colour and size is exactly as drawn.
 */
export function PhoneTriviaCollect({
  view,
  accent,
  onSubmit,
  onTyping,
}: {
  view: Extract<PhoneView, { kind: 'trivia.collect' }>;
  accent: string;
  onSubmit: (input: {
    index: number;
    question: string;
    truth: string;
    lies: [string, string];
  }) => void;
  onTyping: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [truth, setTruth] = useState('');
  const [lieOne, setLieOne] = useState('');
  const [lieTwo, setLieTwo] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Clearing on step change is what turns one form into a two-step flow.
  useEffect(() => {
    setQuestion('');
    setTruth('');
    setLieOne('');
    setLieTwo('');
    setError(null);
  }, [view.step]);

  if (view.submitted) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center text-center"
        style={{ padding: 32, gap: 20 }}
      >
        <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.02em' }}>
          Both sent.
        </div>
        <div style={{ fontSize: 17, lineHeight: 1.5, color: '#8A97AB', maxWidth: 280 }}>
          Put the phone down. We’ll buzz you when the guessing starts.
        </div>
      </div>
    );
  }

  const send = (): void => {
    const trimmed = {
      question: question.trim(),
      truth: truth.trim(),
      lies: [lieOne.trim(), lieTwo.trim()] as [string, string],
    };
    if (!trimmed.question) return setError('Write a question first.');
    if (!trimmed.truth) return setError('The true answer is missing.');
    if (!trimmed.lies[0] || !trimmed.lies[1]) return setError('Both lies are needed.');
    const lower = (v: string): string => v.toLocaleLowerCase();
    if (lower(trimmed.truth) === lower(trimmed.lies[0]) || lower(trimmed.truth) === lower(trimmed.lies[1])) {
      return setError('A lie cannot be the same as the truth.');
    }
    if (lower(trimmed.lies[0]) === lower(trimmed.lies[1])) {
      return setError('The two lies need to be different.');
    }
    setError(null);
    audio.play('submit');
    haptics.buzz('commit');
    onSubmit({ index: view.step - 1, ...trimmed });
  };

  const field = (
    value: string,
    set: (v: string) => void,
    placeholder: string,
    opts: { minHeight: number; border: string; background: string; size: number },
  ) => (
    <textarea
      value={value}
      onChange={(e) => {
        set(e.target.value);
        onTyping();
      }}
      placeholder={placeholder}
      className="w-full resize-none outline-none placeholder:text-[#8A97AB]"
      style={{
        minHeight: opts.minHeight,
        borderRadius: 16,
        background: opts.background,
        border: `2px solid ${opts.border}`,
        boxSizing: 'border-box',
        padding: 16,
        fontSize: opts.size,
        fontWeight: 600,
        lineHeight: 1.3,
        color: '#FBFBFB',
      }}
    />
  );

  return (
    <div className="flex flex-1 flex-col" style={{ padding: '12px 24px 24px', gap: 16 }}>
      <div className="flex items-center justify-between">
        <Mono size={12} tracking={0.06} color="var(--color-meta)">
          Your question
        </Mono>
        <Mono size={12} tracking={0.06} color={accent}>
          {view.step} of {view.steps}
        </Mono>
      </div>
      {field(question, setQuestion, 'What did I do the first time I went camping?', {
        minHeight: 96,
        border: accent,
        background: '#11274C',
        size: 19,
      })}

      <div className="flex flex-col" style={{ gap: 8 }}>
        <div className="flex items-center" style={{ gap: 10 }}>
          <Mono size={12} tracking={0.06} color={accent}>
            The truth
          </Mono>
          <div style={{ height: 1, flex: 1, background: 'rgba(168,243,155,.3)' }} />
        </div>
        {field(truth, setTruth, 'The thing that actually happened', {
          minHeight: 64,
          border: accent,
          background: 'rgba(168,243,155,.14)',
          size: 18,
        })}
      </div>

      <div className="flex flex-col" style={{ gap: 8 }}>
        <div className="flex items-center" style={{ gap: 10 }}>
          <Mono size={12} tracking={0.06} color="var(--color-meta)">
            Two lies
          </Mono>
          <div style={{ height: 1, flex: 1, background: 'rgba(251,251,251,.14)' }} />
        </div>
        {field(lieOne, setLieOne, 'Lie number one…', {
          minHeight: 60,
          border: 'rgba(251,251,251,.18)',
          background: '#11274C',
          size: 18,
        })}
        {field(lieTwo, setLieTwo, 'Lie number two…', {
          minHeight: 60,
          border: 'rgba(251,251,251,.18)',
          background: '#11274C',
          size: 18,
        })}
      </div>

      {error && (
        <div style={{ fontSize: 15, color: '#FC835E', lineHeight: 1.4 }}>{error}</div>
      )}

      <button
        type="button"
        onClick={send}
        className="mt-auto flex items-center justify-center"
        style={{
          height: 76,
          borderRadius: 99,
          background: accent,
          color: '#020E1E',
          fontSize: 24,
          fontWeight: 800,
        }}
      >
        Send to the room
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ guess */

/** P10 — three tappable options. */
export function PhoneTriviaGuess({
  view,
  accent,
  onGuess,
}: {
  view: Extract<PhoneView, { kind: 'trivia.guess' }>;
  accent: string;
  onGuess: (optionId: string) => void;
}) {
  return (
    <div className="flex flex-1 flex-col" style={{ padding: '12px 24px 24px', gap: 16 }}>
      <div className="flex items-center" style={{ gap: 12 }}>
        <div
          className="flex items-center justify-center"
          style={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            background: view.subjectColor,
            color: '#020E1E',
            fontSize: 18,
            fontWeight: 800,
          }}
        >
          {view.subjectName.slice(0, 1).toUpperCase()}
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.01em' }}>
          About {view.subjectName}
        </div>
      </div>

      <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.25, textWrap: 'pretty' }}>
        {view.question}
      </div>

      <div className="flex flex-1 flex-col" style={{ gap: 14 }}>
        {view.options.map((option, i) => {
          const chosen = view.guessedId === option.id;
          return (
            <button
              key={option.id}
              type="button"
              disabled={view.guessedId !== null}
              onClick={() => {
                audio.play('lock');
              haptics.buzz('commit');
                onGuess(option.id);
              }}
              className="relative flex flex-1 items-center overflow-hidden text-left transition active:scale-[.98]"
              style={{
                borderRadius: 20,
                background: '#11274C',
                border: `3px solid ${chosen ? accent : 'rgba(251,251,251,.18)'}`,
                boxSizing: 'border-box',
                padding: 20,
                gap: 18,
                opacity: view.guessedId && !chosen ? 0.45 : 1,
              }}
            >
              {chosen && <span className="gn-shine" />}
              <Mono size={20} weight={700} tracking={0} color={accent} style={{ flex: 'none' }}>
                {SLOTS[i]}
              </Mono>
              <div style={{ fontSize: 21, fontWeight: 600, lineHeight: 1.3 }}>
                {option.text}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- sit out */

/**
 * P11 — the subject's own question.
 *
 * The one phone screen that flips to a full accent background, as designed:
 * it should be obvious across the room that this person is out of this round.
 */
export function PhoneTriviaSitOut({
  view,
  accent,
  subjectInitial,
}: {
  view: Extract<PhoneView, { kind: 'trivia.sitout' }>;
  accent: string;
  subjectInitial: string;
}) {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center text-center"
      style={{ padding: '12px 24px 32px', gap: 24, background: accent, color: '#020E1E' }}
    >
      <div
        className="flex items-center justify-center"
        style={{
          width: 96,
          height: 96,
          borderRadius: '50%',
          background: '#020E1E',
          color: accent,
          fontSize: 44,
          fontWeight: 800,
        }}
      >
        {subjectInitial}
      </div>
      <div
        style={{ fontSize: 36, fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1.1 }}
      >
        This one’s about you
      </div>
      <div
        style={{ fontSize: 19, lineHeight: 1.5, maxWidth: 280, fontWeight: 500 }}
      >
        Sit back. Say nothing. Try to keep your face still while everyone else decides
        who you are.
      </div>
      <Mono
        size={13}
        tracking={0.06}
        style={{
          padding: '14px 22px',
          borderRadius: 99,
          background: 'rgba(2,14,30,.14)',
        }}
      >
        {view.guessesIn} of {view.guesserCount} have guessed
      </Mono>
    </div>
  );
}
