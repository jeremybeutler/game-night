import { useState } from 'react';
import { audio } from '../lib/audio';
import { narrator } from '../lib/narrator';
import { Mono } from './Mono';

/**
 * The "SOUND ON" pill from the mocks, made real.
 *
 * It appeared on every host screen in the design and did nothing until now.
 * Clicking it stops the music and every cue, and the choice is remembered.
 */
export function SoundToggle() {
  const [on, setOn] = useState(() => audio.isEnabled());
  const [voice, setVoice] = useState(() => narrator.isEnabled());

  return (
    <div className="flex items-center" style={{ gap: 12 }}>
    <button
      type="button"
      onClick={() => {
        const next = !on;
        setOn(next);
        audio.setEnabled(next);
        if (next) audio.play('join');
      }}
      className="flex items-center transition"
      style={{
        gap: 12,
        padding: '14px 24px',
        borderRadius: 99,
        background: 'rgba(251,251,251,.08)',
      }}
    >
      <div
        style={{
          width: 14,
          height: 14,
          borderRadius: '50%',
          background: on ? '#A8F39B' : '#8A97AB',
        }}
      />
      <Mono size={22} color={on ? undefined : 'var(--color-meta)'}>
        {on ? 'Sound on' : 'Sound off'}
      </Mono>
    </button>

    {/* Separate switch: plenty of rooms will want the music and keep the
        narrator quiet, or the other way round. */}
    {narrator.isSupported() && (
      <button
        type="button"
        onClick={() => {
          const next = !voice;
          setVoice(next);
          narrator.setEnabled(next);
          if (next) narrator.say('final.winner', { winner: 'This', score: 'the narrator' }, true);
        }}
        className="flex items-center transition"
        style={{
          gap: 12,
          padding: '14px 24px',
          borderRadius: 99,
          background: 'rgba(251,251,251,.08)',
          opacity: on ? 1 : 0.4,
        }}
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: '50%',
            background: voice && on ? '#A8F39B' : '#8A97AB',
          }}
        />
        <Mono size={22} color={voice && on ? undefined : 'var(--color-meta)'}>
          {/* Say why it is off when the browser has nothing good to offer, so
              it reads as a deliberate choice rather than a broken feature. */}
          {voice ? 'Voice on' : narrator.hasGoodVoice() ? 'Voice off' : 'No good voice'}
        </Mono>
      </button>
    )}
    </div>
  );
}
