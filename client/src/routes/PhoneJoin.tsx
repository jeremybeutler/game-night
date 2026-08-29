import { useRef, type FormEvent } from 'react';
import {
  NAME_MAX_LENGTH,
  ROOM_CODE_LENGTH,
  normalizeRoomCode,
  type AppError,
} from '@gn/shared';
import { Brand } from '../design/Brand';
import { Mono } from '../design/Mono';
import type { WakeState } from '../hooks/useServerWake';

interface PhoneJoinProps {
  code: string;
  name: string;
  onCode: (value: string) => void;
  onName: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  connected: boolean;
  wake: WakeState;
  error: AppError | null;
  roomEnded: boolean;
  displayUrl: string;
}

/** P1 — Join. */
export function PhoneJoin({
  code,
  name,
  onCode,
  onName,
  onSubmit,
  busy,
  connected,
  wake,
  error,
  roomEnded,
  displayUrl,
}: PhoneJoinProps) {
  const codeInput = useRef<HTMLInputElement>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    onSubmit();
  };

  const ready =
    code.length === ROOM_CODE_LENGTH && name.trim().length > 0 && connected && !busy;

  return (
    <form
      onSubmit={submit}
      className="flex flex-1 flex-col"
      style={{
        padding: '56px 24px 32px',
        gap: 32,
        background: 'radial-gradient(120% 80% at 50% 0%, #11274C 0%, #020E1E 60%)',
      }}
    >
      <div className="flex flex-col items-center" style={{ gap: 20 }}>
        <Brand dot={44} />
        <div style={{ fontSize: 38, fontWeight: 900, letterSpacing: '-0.03em' }}>
          Game night
        </div>
      </div>

      {(roomEnded || error || wake === 'waking' || wake === 'unreachable') && (
        <div
          role="status"
          style={{
            borderRadius: 18,
            padding: '14px 18px',
            background: 'rgba(252,131,94,.14)',
            border: '1px solid rgba(252,131,94,.45)',
            fontSize: 15,
            lineHeight: 1.45,
          }}
        >
          {roomEnded
            ? 'This room has ended. Ask for the new code.'
            : error
              ? error.message
              : wake === 'unreachable'
                ? "Can't reach the server. Try again in a minute."
                : 'Waking the server up — this takes up to a minute.'}
        </div>
      )}

      {/* ------------------------------------------------------ room code */}
      <div className="flex flex-col" style={{ gap: 12 }}>
        <Mono size={13} tracking={0.06} color="var(--color-meta)">
          Room code
        </Mono>

        {/* Four boxes with one real input laid over them: native keyboard,
            native paste, native autofill — but the designed appearance. */}
        <div
          className="relative"
          onClick={() => codeInput.current?.focus()}
          role="presentation"
        >
          <div className="flex" style={{ gap: 10 }}>
            {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => {
              const char = code[i];
              const isCaret = i === code.length;
              return (
                <div
                  key={i}
                  className="flex flex-1 items-center justify-center"
                  style={{
                    height: 84,
                    borderRadius: 18,
                    background: '#11274C',
                    border: `2px solid ${
                      char || isCaret ? '#FC835E' : 'rgba(251,251,251,.2)'
                    }`,
                    boxSizing: 'border-box',
                    fontFamily: "'Space Mono', ui-monospace, monospace",
                    fontSize: 40,
                    fontWeight: 700,
                    color: char ? '#FBFBFB' : '#8A97AB',
                  }}
                >
                  {char ?? (isCaret ? '|' : '')}
                </div>
              );
            })}
          </div>
          <input
            ref={codeInput}
            value={code}
            onChange={(e) => onCode(normalizeRoomCode(e.target.value))}
            maxLength={ROOM_CODE_LENGTH}
            inputMode="text"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="one-time-code"
            spellCheck={false}
            aria-label="Room code"
            className="absolute inset-0 h-full w-full opacity-0"
          />
        </div>
      </div>

      {/* ----------------------------------------------------------- name */}
      <div className="flex flex-col" style={{ gap: 12 }}>
        <Mono size={13} tracking={0.06} color="var(--color-meta)">
          Your name
        </Mono>
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          maxLength={NAME_MAX_LENGTH}
          placeholder="Type it…"
          autoComplete="nickname"
          aria-label="Your name"
          style={{
            height: 72,
            borderRadius: 18,
            background: '#11274C',
            border: '2px solid rgba(251,251,251,.2)',
            boxSizing: 'border-box',
            padding: '0 22px',
            fontSize: 24,
            fontWeight: 600,
            color: '#FBFBFB',
          }}
          className="outline-none placeholder:text-[#8A97AB] focus:border-[#FC835E]"
        />
        <div style={{ fontSize: 15, lineHeight: 1.5, color: '#8A97AB' }}>
          Twelve characters, no promises about what your friends will do with it.
        </div>
      </div>

      {/* --------------------------------------------------------- submit */}
      <div className="mt-auto flex flex-col" style={{ gap: 14 }}>
        <button
          type="submit"
          disabled={!ready}
          style={{
            height: 76,
            borderRadius: 99,
            background: '#FBFBFB',
            color: '#020E1E',
            fontSize: 24,
            fontWeight: 800,
          }}
          className="flex items-center justify-center transition disabled:opacity-40"
        >
          {busy ? 'Letting you in…' : 'Let me in'}
        </button>
        <Mono
          size={13}
          color="var(--color-meta)"
          style={{ textAlign: 'center' }}
        >
          {displayUrl}
        </Mono>
      </div>
    </form>
  );
}
