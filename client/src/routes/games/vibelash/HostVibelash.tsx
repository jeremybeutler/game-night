import type { HostView, VibelashAnswerView } from '@gn/shared';
import { Mono } from '../../../design/Mono';
import { tilt } from '../../../design/wobble';
import { Burst, Underline } from '../../../design/Scrawl';

/* ------------------------------------------------------------------ write */

export function VibelashWrite({
  view,
}: {
  view: Extract<HostView, { kind: 'vibelash.write' }>;
}) {
  return (
    <div
      className="flex flex-1 flex-col justify-center"
      style={{ gap: 56, padding: '0 120px' }}
    >
      <Mono size={30} tracking={0.06} color="#FC835E">
        Everyone’s writing
      </Mono>

      {/*
        The mock shows one prompt here, which only works if the whole room
        answers the same thing. Prompts are paired two-players-to-one, so there
        is no single prompt to show — the headline takes the slot at the same
        size and the prompts appear on the matchup screen instead.
      */}
      <div
        style={{
          fontSize: 104,
          fontWeight: 800,
          letterSpacing: '-0.035em',
          lineHeight: 1.05,
          maxWidth: 1500,
          textWrap: 'pretty',
        }}
      >
        {view.waiting.names.length === 0
          ? 'Everybody’s in. Nice.'
          : 'Heads down. Answers are landing.'}
      </div>

      <div className="flex items-center" style={{ gap: 28 }}>
        <Mono size={36} color="var(--color-pale)">
          {view.waiting.names.length === 0
            ? 'All answers in'
            : `Waiting on ${view.waiting.names.length} ${
                view.waiting.names.length === 1 ? 'player' : 'players'
              }`}
        </Mono>
        <div className="flex flex-wrap" style={{ gap: 14 }}>
          {view.waiting.names.map((name) => (
            <div
              key={name}
              style={{
                padding: '14px 28px',
                borderRadius: 99,
                background: 'rgba(251,251,251,.08)',
                fontSize: 30,
                fontWeight: 600,
                color: '#8A97AB',
              }}
            >
              {name}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The live scoreboard rail that sits in the write screen's footer. */
export function ScoreRail({
  view,
}: {
  view: Extract<HostView, { kind: 'vibelash.write' }>;
}) {
  return (
    <div className="flex flex-wrap" style={{ gap: 12 }}>
      {view.scores.map((line, i) => {
        const leading = i < 3;
        return (
          <div
            key={line.playerId}
            className="flex items-center"
            style={{
              gap: 10,
              padding: '12px 22px',
              borderRadius: 99,
              background: leading ? 'rgba(168,243,155,.16)' : 'rgba(251,251,251,.06)',
            }}
          >
            <div
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: leading ? '#A8F39B' : '#8A97AB',
              }}
            />
            <div
              style={{
                fontSize: 26,
                fontWeight: 600,
                color: leading ? '#FBFBFB' : '#8A97AB',
              }}
            >
              {line.name} {line.score}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- matchup */

export function VibelashMatchup({
  view,
}: {
  view: Extract<HostView, { kind: 'vibelash.matchup' }>;
}) {
  return (
    <>
      <div className="flex-none text-center" style={{ padding: '8px 120px 36px' }}>
        <div
          style={{
            fontSize: 46,
            fontWeight: 600,
            color: '#BADBFF',
            letterSpacing: '-0.01em',
          }}
        >
          {view.prompt}
        </div>
      </div>

      <div
        className="grid flex-1 items-center"
        style={{
          gridTemplateColumns: '1fr 120px 1fr',
          padding: '0 72px 40px',
          boxSizing: 'border-box',
        }}
      >
        <AnswerCard slot="A" text={view.answers[0]?.text ?? ''} highlighted />
        <div className="relative flex items-center justify-center">
          <Burst />
          <div
            className="relative"
            style={{
              fontSize: 56,
              fontWeight: 900,
              color: '#8A97AB',
              letterSpacing: '-0.02em',
              zIndex: 2,
            }}
          >
            vs
          </div>
        </div>
        <AnswerCard slot="B" text={view.answers[1]?.text ?? ''} />
      </div>
    </>
  );
}

function AnswerCard({
  slot,
  text,
  highlighted = false,
}: {
  slot: 'A' | 'B';
  text: string;
  highlighted?: boolean;
}) {
  return (
    <div
      className="gn-dots gn-sticker flex flex-col justify-between"
      style={{
        background: '#11274C',
        border: `5px solid ${highlighted ? '#FC835E' : 'rgba(251,251,251,.16)'}`,
        borderRadius: 28,
        padding: 56,
        minHeight: 520,
        boxSizing: 'border-box',
        gap: 32,
        transform: tilt(`matchup-${slot}`, slot === 'A' ? -1 : 1),
      }}
    >
      <Mono size={30} tracking={0.06} color={highlighted ? '#FC835E' : '#BADBFF'}>
        {slot}
      </Mono>
      <div
        style={{
          fontSize: 66,
          fontWeight: 700,
          lineHeight: 1.15,
          letterSpacing: '-0.02em',
          textWrap: 'pretty',
        }}
      >
        “{text}”
      </div>
      <Mono size={26} color="var(--color-meta)">
        Tap {slot} on your phone
      </Mono>
    </div>
  );
}

/* ----------------------------------------------------------------- reveal */

export function VibelashReveal({
  view,
}: {
  view: Extract<HostView, { kind: 'vibelash.reveal' }>;
}) {
  const [a, b] = view.answers;
  const winner = a && b ? (a.votes >= b.votes ? a : b) : a;

  return (
    <div
      className="flex flex-1 flex-col"
      style={{ gap: 44, padding: '20px 72px 56px', boxSizing: 'border-box' }}
    >
      <div className="relative inline-block self-start">
        <div style={{ fontSize: 88, fontWeight: 900, letterSpacing: '-0.04em' }}>
          {view.headline}
        </div>
        <Underline />
      </div>

      <div
        className="grid flex-1"
        style={{ gridTemplateColumns: '1fr 1fr', gap: 32 }}
      >
        {view.answers.map((answer) => (
          <RevealCard
            key={answer.slot}
            answer={answer}
            won={answer.slot === winner?.slot}
          />
        ))}
      </div>

      <Mono size={28} color="var(--color-meta)">
        {view.nextIn}
      </Mono>
    </div>
  );
}

function RevealCard({ answer, won }: { answer: VibelashAnswerView; won: boolean }) {
  const ink = won ? '#020E1E' : '#FBFBFB';
  const pct = Math.round(answer.share * 100);

  return (
    <div
      className="gn-dots gn-sticker flex flex-col justify-between"
      style={{
        background: won ? '#FC835E' : '#11274C',
        color: ink,
        borderRadius: 28,
        padding: 48,
        gap: 28,
        transform: tilt(`reveal-${answer.slot}`, won ? -1 : 0.8),
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center" style={{ gap: 18 }}>
          <div
            className="flex items-center justify-center"
            style={{
              width: 66,
              height: 66,
              borderRadius: '50%',
              background: won ? '#020E1E' : answer.authorColor,
              color: won ? '#FC835E' : '#020E1E',
              fontSize: 30,
              fontWeight: 800,
            }}
          >
            {answer.authorName.slice(0, 1).toUpperCase()}
          </div>
          <div style={{ fontSize: 44, fontWeight: 800 }}>{answer.authorName}</div>
        </div>
        {/* The score lands as a rubber stamp rather than appearing. */}
        <Mono
          key={answer.points}
          size={40}
          weight={700}
          color={won ? undefined : '#8A97AB'}
          className="gn-slam"
          style={{
            border: `4px solid ${won ? '#020E1E' : 'rgba(251,251,251,.3)'}`,
            borderRadius: 10,
            padding: '4px 14px',
          }}
        >
          +{answer.points}
        </Mono>
      </div>

      <div
        style={{
          fontSize: 58,
          fontWeight: 700,
          lineHeight: 1.15,
          letterSpacing: '-0.02em',
          color: won ? ink : '#BADBFF',
        }}
      >
        “{answer.text}”
      </div>

      <div className="flex flex-col" style={{ gap: 14 }}>
        <div
          className="flex justify-between"
          style={{
            fontFamily: "'Space Mono', ui-monospace, monospace",
            fontSize: 28,
            letterSpacing: '0.05em',
            color: won ? ink : '#8A97AB',
          }}
        >
          <div>
            {answer.votes} {answer.votes === 1 ? 'VOTE' : 'VOTES'}
          </div>
          <div>{pct}%</div>
        </div>
        <div
          style={{
            height: 22,
            borderRadius: 99,
            background: won ? 'rgba(2,14,30,.22)' : 'rgba(251,251,251,.12)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              background: won ? '#020E1E' : '#BADBFF',
              borderRadius: 99,
            }}
          />
        </div>
        <div className="flex flex-wrap" style={{ gap: 12 }}>
          {answer.voterNames.map((name) => (
            <Mono
              key={name}
              size={24}
              tracking={0.02}
              color={won ? undefined : '#BADBFF'}
              style={{
                padding: '10px 20px',
                borderRadius: 99,
                background: won ? 'rgba(2,14,30,.14)' : 'rgba(251,251,251,.08)',
              }}
            >
              {name}
            </Mono>
          ))}
        </div>
      </div>
    </div>
  );
}
