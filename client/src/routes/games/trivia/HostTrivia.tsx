import type { HostView } from '@gn/shared';
import { Mono } from '../../../design/Mono';

const SLOTS = ['A', 'B', 'C'] as const;

/* ---------------------------------------------------------------- collect */

export function TriviaCollect({
  view,
  accent,
  onStart,
}: {
  view: Extract<HostView, { kind: 'trivia.collect' }>;
  accent: string;
  onStart: () => void;
}) {
  return (
    <div
      className="flex flex-1 flex-col"
      style={{ gap: 44, padding: '24px 72px 48px', boxSizing: 'border-box' }}
    >
      <div className="flex items-end justify-between" style={{ gap: 40 }}>
        <div className="flex flex-col" style={{ gap: 16 }}>
          <div
            style={{ fontSize: 88, fontWeight: 900, letterSpacing: '-0.04em', lineHeight: 1 }}
          >
            Write a question about yourself
          </div>
          <div style={{ fontSize: 38, fontWeight: 500, color: '#BADBFF' }}>
            One true answer, two lies. Make it hard.
          </div>
        </div>
        <div className="flex flex-col items-end" style={{ gap: 16 }}>
          <Mono size={110} weight={700} tracking={0} color={accent} style={{ lineHeight: 1 }}>
            {view.waiting.done}/{view.waiting.total}
          </Mono>
          {/* Everyone has written at least one: the host need not wait for
              stragglers still typing their second. */}
          {view.canStart && (
            <button
              type="button"
              onClick={onStart}
              style={{
                padding: '18px 36px',
                borderRadius: 99,
                background: accent,
                color: '#020E1E',
                fontSize: 30,
                fontWeight: 800,
              }}
            >
              Start with what we’ve got
            </button>
          )}
        </div>
      </div>

      <div
        className="grid flex-1"
        style={{
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gridAutoRows: '1fr',
          gap: 24,
        }}
      >
        {view.lines.map((line) => {
          const done = line.submitted >= 2;
          return (
            <div
              key={line.name}
              className="flex flex-col justify-between"
              style={{
                background: done ? accent : '#11274C',
                color: done ? '#020E1E' : '#FBFBFB',
                borderRadius: 20,
                padding: 32,
              }}
            >
              <div
                className="flex items-center justify-center"
                style={{
                  width: 76,
                  height: 76,
                  borderRadius: '50%',
                  background: done ? '#020E1E' : line.color,
                  color: done ? accent : '#020E1E',
                  fontSize: 34,
                  fontWeight: 800,
                }}
              >
                {line.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="flex flex-col" style={{ gap: 6 }}>
                <div className="truncate" style={{ fontSize: 46, fontWeight: 800 }}>
                  {line.name}
                </div>
                <Mono size={24} color={done ? undefined : '#8A97AB'}>
                  {done ? 'Done' : line.typing ? 'Typing…' : `${line.submitted} of 2`}
                </Mono>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- question */

export function TriviaQuestion({
  view,
  accent,
}: {
  view: Extract<HostView, { kind: 'trivia.question' }>;
  accent: string;
}) {
  return (
    <div
      className="flex flex-1 flex-col justify-center"
      style={{ gap: 48, padding: '0 88px' }}
    >
      <div className="flex items-center" style={{ gap: 24 }}>
        <div
          className="flex items-center justify-center"
          style={{
            width: 92,
            height: 92,
            borderRadius: '50%',
            background: view.subjectColor,
            color: '#020E1E',
            fontSize: 42,
            fontWeight: 800,
          }}
        >
          {view.subjectName.slice(0, 1).toUpperCase()}
        </div>
        <Mono size={32} tracking={0.06} color={accent}>
          This one is about {view.subjectName}
        </Mono>
      </div>

      <div
        style={{
          fontSize: 84,
          fontWeight: 800,
          letterSpacing: '-0.035em',
          lineHeight: 1.1,
          textWrap: 'pretty',
          maxWidth: 1600,
        }}
      >
        {view.question}
      </div>

      <div
        className="grid"
        style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 24 }}
      >
        {view.options.map((option, i) => (
          <div
            key={option.id}
            className="flex flex-col justify-between"
            style={{
              background: '#11274C',
              borderRadius: 20,
              padding: 36,
              minHeight: 260,
              boxSizing: 'border-box',
              gap: 24,
            }}
          >
            <Mono size={32} weight={700} tracking={0} color={accent}>
              {SLOTS[i]}
            </Mono>
            <div style={{ fontSize: 44, fontWeight: 600, lineHeight: 1.15 }}>
              {option.text}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- reveal */

export function TriviaReveal({
  view,
  accent,
}: {
  view: Extract<HostView, { kind: 'trivia.reveal' }>;
  accent: string;
}) {
  return (
    <div
      className="flex flex-1 flex-col"
      style={{ gap: 36, padding: '16px 72px 52px', boxSizing: 'border-box' }}
    >
      <div
        style={{ fontSize: 44, fontWeight: 600, color: '#BADBFF', letterSpacing: '-0.01em' }}
      >
        {view.question}
      </div>

      <div
        className="grid flex-1"
        style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 28 }}
      >
        {view.options.map((option, i) => {
          const right = option.correct === true;
          const names = option.guesserNames ?? [];
          return (
            <div
              key={option.id}
              className="flex flex-col"
              style={{
                background: right ? accent : '#11274C',
                color: right ? '#020E1E' : '#FBFBFB',
                borderRadius: 24,
                padding: 36,
                gap: 26,
                opacity: right ? 1 : 0.7,
              }}
            >
              <div className="flex items-center justify-between">
                <Mono size={30} weight={700} tracking={0} color={right ? undefined : '#8A97AB'}>
                  {SLOTS[i]}
                </Mono>
                {right ? (
                  <Mono
                    size={26}
                    style={{
                      padding: '10px 20px',
                      borderRadius: 99,
                      background: 'rgba(2,14,30,.16)',
                    }}
                  >
                    Correct · +1000
                  </Mono>
                ) : (
                  <Mono size={26} color="var(--color-meta)">
                    {names.length} guessed
                  </Mono>
                )}
              </div>

              <div
                style={{
                  fontSize: 40,
                  fontWeight: right ? 800 : 600,
                  lineHeight: 1.15,
                  color: right ? undefined : '#BADBFF',
                }}
              >
                {option.text}
              </div>

              <div className="mt-auto flex flex-col" style={{ gap: 12 }}>
                {names.map((name) => (
                  <div key={name} className="flex items-center" style={{ gap: 14 }}>
                    <div
                      className="flex items-center justify-center"
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: '50%',
                        background: right ? 'rgba(2,14,30,.16)' : 'rgba(251,251,251,.12)',
                        color: right ? '#020E1E' : '#BADBFF',
                        fontSize: 22,
                        fontWeight: 800,
                      }}
                    >
                      {name.slice(0, 1).toUpperCase()}
                    </div>
                    <div
                      style={{
                        fontSize: 30,
                        fontWeight: 600,
                        color: right ? '#020E1E' : '#BADBFF',
                      }}
                    >
                      {name}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
