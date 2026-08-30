import { useState } from 'react';
import { audio } from '../lib/audio';
import { Mono } from './Mono';

/**
 * The "SOUND ON" pill from the mocks, made real.
 *
 * It appeared on every host screen in the design and did nothing until now.
 * Clicking it stops the music and every cue, and the choice is remembered.
 */
export function SoundToggle() {
  const [on, setOn] = useState(() => audio.isEnabled());

  return (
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

  );
}
