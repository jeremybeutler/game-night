import type { ActionType, HostView, TimerSpec } from '@gn/shared';
import { Mono } from '../../../design/Mono';
import { useCountdown } from '../../../design/Countdown';

/** The big label, split across lines exactly as the mock does. */
const ACTION_LINES: Record<ActionType, string[]> = {
  hands: ['HANDS', 'UP'],
  fingers: ['FINGERS'],
  point: ['POINT AT', 'SOMEONE'],
};

const ACTION_LEAD: Record<ActionType, string> = {
  hands: 'This round you will',
  fingers: 'This round you will hold up',
  point: 'This round you will',
};

/* ------------------------------------------------------------------ intro */

/**
 * Round intro. Vibin' It is the one mode that floods whole screens with its
 * accent, because these are read from across the room rather than up close.
 */
export function VibinitIntro({
  view,
  accent,
}: {
  view: Extract<HostView, { kind: 'vibinit.intro' }>;
  accent: string;
}) {
  const lines = ACTION_LINES[view.actionType];
  // 300px for two lines, 340 for the single-line FINGERS, as designed.
  const size = lines.length === 1 ? 340 : 300;

  return (
    <div
      className="flex flex-1 flex-col items-center justify-center"
      style={{ gap: 44, background: accent }}
    >
      <Mono size={44} tracking={0.1} color="rgba(251,251,251,.75)">
        {ACTION_LEAD[view.actionType]}
      </Mono>
      <div
        className="text-center"
        style={{
          fontSize: size,
          fontWeight: 900,
          letterSpacing: '-0.055em',
          lineHeight: 0.88,
        }}
      >
        {lines.map((line) => (
          <div key={line}>{line}</div>
        ))}
      </div>
      <Mono
        size={36}
        tracking={0.06}
        style={{
          padding: '20px 40px',
          borderRadius: 99,
          background: 'rgba(2,14,30,.2)',
        }}
      >
        {view.subline}
      </Mono>
    </div>
  );
}

/* -------------------------------------------------------------------- cue */

/**
 * The starting gun.
 *
 * Full-bleed accent, one enormous numeral, no timer bar — this is not a
 * progress indicator, it is a countdown the whole room acts on together. The
 * numeral comes from the frame's own timer so it stays in step with the
 * phones.
 */
export function VibinitCue({
  view,
  accent,
  timer,
}: {
  view: Extract<HostView, { kind: 'vibinit.cue' }>;
  accent: string;
  timer: TimerSpec | null;
}) {
  const { seconds } = useCountdown(timer);
  const count = Math.max(0, Math.min(3, seconds));

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={{ borderRadius: 28, background: accent, color: '#FBFBFB' }}
    >
      <Mono
        size={60}
        tracking={0.12}
        weight={700}
        style={{ position: 'absolute', top: 64, left: 0, right: 0, textAlign: 'center' }}
      >
        Everybody act on
      </Mono>

      <div
        className="gn-pulse"
        style={{
          fontSize: 660,
          fontWeight: 900,
          lineHeight: 0.9,
          letterSpacing: '-0.06em',
        }}
      >
        {count === 0 ? 'GO' : count}
      </div>

      <div
        className="flex flex-col items-center"
        style={{ position: 'absolute', bottom: 48, left: 0, right: 0, gap: 20 }}
      >
        <div
          className="uppercase"
          style={{ fontSize: 120, fontWeight: 900, letterSpacing: '-0.04em', lineHeight: 1 }}
        >
          {view.actionLabel}
        </div>
        <Mono size={32} tracking={0.08} color="rgba(251,251,251,.8)">
          Phones down · heads up
        </Mono>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- discuss */

export function VibinitDiscuss({
  view,
  timer,
}: {
  view: Extract<HostView, { kind: 'vibinit.discuss' }>;
  timer: TimerSpec | null;
}) {
  const { seconds, state } = useCountdown(timer);
  const mm = Math.floor(seconds / 60);
  const ss = (seconds % 60).toString().padStart(2, '0');

  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center" style={{ gap: 16 }}>
        <Mono size={46} tracking={0.1} color="#FC835E">
          Who was faking it?
        </Mono>
        <Mono
          size={400}
          weight={700}
          tracking={-0.02}
          color="#FC835E"
          className={state === 'critical' ? 'gn-pulse' : undefined}
          style={{ lineHeight: 0.9 }}
        >
          {mm}:{ss}
        </Mono>
        <div
          style={{
            fontSize: 52,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: '#BADBFF',
          }}
        >
          Accuse someone. Out loud.
        </div>
      </div>

      <div
        className="flex flex-none flex-wrap justify-center"
        style={{ padding: '0 56px 44px', gap: 16 }}
      >
        {view.players.map((player) => (
          <div
            key={player.id}
            className="flex items-center"
            style={{
              gap: 14,
              padding: '16px 28px',
              borderRadius: 99,
              background: '#11274C',
              opacity: player.connected ? 1 : 0.45,
            }}
          >
            <div
              className="flex items-center justify-center"
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: player.color,
                color: '#020E1E',
                fontSize: 22,
                fontWeight: 800,
              }}
            >
              {player.name.slice(0, 1).toUpperCase()}
            </div>
            <div style={{ fontSize: 34, fontWeight: 600 }}>{player.name}</div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ----------------------------------------------------------------- voting */

export function VibinitVoting({
  view,
  accent,
}: {
  view: Extract<HostView, { kind: 'vibinit.voting' }>;
  accent: string;
}) {
  return (
    <div
      className="flex flex-1 flex-col"
      style={{ gap: 40, padding: '24px 72px 48px', boxSizing: 'border-box' }}
    >
      <div className="flex items-end justify-between" style={{ gap: 40 }}>
        <div className="flex flex-col" style={{ gap: 14 }}>
          <div
            style={{ fontSize: 96, fontWeight: 900, letterSpacing: '-0.04em', lineHeight: 1 }}
          >
            Lock in your vote
          </div>
          <Mono size={32} color="var(--color-meta)">
            Nobody sees a vote until everyone has voted
          </Mono>
        </div>
        <Mono size={130} weight={700} tracking={0} color={accent} style={{ lineHeight: 1 }}>
          {view.votesIn}/{view.voterCount}
        </Mono>
      </div>

      <div
        className="grid flex-1"
        style={{
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gridAutoRows: '1fr',
          gap: 24,
        }}
      >
        {view.lines.map((line) => (
          <div
            key={line.playerId}
            className="flex flex-col justify-between"
            style={{
              background: line.voted ? accent : '#11274C',
              color: '#FBFBFB',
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
                background: line.voted ? '#FBFBFB' : line.color,
                color: line.voted ? accent : '#020E1E',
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
              <Mono size={24} color={line.voted ? undefined : '#8A97AB'}>
                {line.voted ? 'Voted' : 'Still deciding'}
              </Mono>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- reveal */

export function VibinitReveal({
  view,
  accent,
}: {
  view: Extract<HostView, { kind: 'vibinit.reveal' }>;
  accent: string;
}) {
  const found = view.votes.filter((v) => v.correct).length;
  const sleuths = view.votes.filter((v) => v.voterName !== view.fakerName).length;

  return (
    <div
      className="flex flex-1 flex-col"
      style={{ gap: 22, padding: '4px 56px 28px', boxSizing: 'border-box' }}
    >
      <div className="grid flex-1" style={{ gridTemplateColumns: '1fr 1fr', gap: 28 }}>
        <div
          className="flex flex-col"
          style={{ background: '#11274C', borderRadius: 24, padding: 44, gap: 22 }}
        >
          <Mono size={28} tracking={0.07} color="var(--color-pale)">
            Everyone else got
          </Mono>
          <div
            style={{
              fontSize: 70,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              lineHeight: 1.08,
              textWrap: 'pretty',
            }}
          >
            {view.realPrompt}
          </div>
        </div>

        <div
          className="flex flex-col"
          style={{ background: accent, color: '#FBFBFB', borderRadius: 24, padding: 44, gap: 22 }}
        >
          <Mono size={28} tracking={0.07}>
            {view.fakerName} got
          </Mono>
          <div
            style={{
              fontSize: 70,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              lineHeight: 1.08,
              textWrap: 'pretty',
            }}
          >
            {view.fakerPrompt}
          </div>
          <Mono
            size={26}
            color="rgba(251,251,251,.8)"
            style={{ marginTop: 'auto' }}
          >
            And they had no idea
          </Mono>
        </div>
      </div>

      <div
        className="grid flex-none"
        style={{ gridTemplateColumns: '1.15fr 1fr 1fr', gap: 28 }}
      >
        <div
          className="flex items-center"
          style={{
            background: '#FC835E',
            color: '#020E1E',
            borderRadius: 24,
            padding: '36px 40px',
            gap: 28,
          }}
        >
          <div
            className="flex flex-none items-center justify-center"
            style={{
              width: 104,
              height: 104,
              borderRadius: '50%',
              background: '#020E1E',
              color: '#FC835E',
              fontSize: 46,
              fontWeight: 800,
            }}
          >
            {view.fakerName.slice(0, 1).toUpperCase()}
          </div>
          <div className="flex flex-col" style={{ gap: 6 }}>
            <Mono size={24} tracking={0.06}>
              The Faker was
            </Mono>
            <div
              style={{ fontSize: 62, fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1 }}
            >
              {view.fakerName}
            </div>
          </div>
        </div>

        <div
          className="flex flex-col justify-center"
          style={{ background: '#11274C', borderRadius: 24, padding: '36px 40px', gap: 12 }}
        >
          <Mono size={24} tracking={0.06} color="var(--color-meta)">
            Verdict
          </Mono>
          <div
            style={{
              fontSize: 56,
              fontWeight: 900,
              letterSpacing: '-0.03em',
              color: view.caught ? '#A8F39B' : '#FC835E',
            }}
          >
            {view.caught ? 'Caught' : 'Got away'}
          </div>
          <Mono size={26} color="var(--color-pale)">
            {found} of {sleuths} votes found them
          </Mono>
        </div>

        <div
          className="flex flex-col justify-center"
          style={{ background: '#11274C', borderRadius: 24, padding: '36px 40px', gap: 12 }}
        >
          <Mono size={24} tracking={0.06} color="var(--color-meta)">
            Who voted for whom
          </Mono>
          <div className="flex flex-wrap" style={{ gap: 8 }}>
            {view.votes.map((vote) => (
              <Mono
                key={vote.voterName}
                size={20}
                tracking={0.02}
                color={vote.correct ? '#A8F39B' : '#8A97AB'}
                style={{
                  padding: '8px 14px',
                  borderRadius: 99,
                  background: 'rgba(251,251,251,.06)',
                }}
              >
                {vote.voterName} → {vote.targetName}
              </Mono>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- titles */

export function VibinitTitles({
  view,
  accent,
}: {
  view: Extract<HostView, { kind: 'vibinit.titles' }>;
  accent: string;
}) {
  return (
    <div
      className="flex flex-1 flex-col"
      style={{ gap: 40, padding: '16px 72px 56px', boxSizing: 'border-box' }}
    >
      <div style={{ fontSize: 104, fontWeight: 900, letterSpacing: '-0.045em', lineHeight: 1 }}>
        {view.winner ? `${view.winner.name} read the room` : 'Nobody read the room'}
      </div>

      <div className="grid flex-1" style={{ gridTemplateColumns: '1.25fr 1fr 1fr', gap: 32 }}>
        <div
          className="flex flex-col justify-between"
          style={{ background: accent, color: '#FBFBFB', borderRadius: 28, padding: 48, gap: 24 }}
        >
          <Mono size={28} tracking={0.07}>
            Winner
          </Mono>
          {view.winner && (
            <div className="flex items-center" style={{ gap: 28 }}>
              <div
                className="flex flex-none items-center justify-center"
                style={{
                  width: 170,
                  height: 170,
                  borderRadius: '50%',
                  background: '#FBFBFB',
                  color: accent,
                  fontSize: 76,
                  fontWeight: 800,
                }}
              >
                {view.winner.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="flex flex-col" style={{ gap: 8 }}>
                <div
                  style={{ fontSize: 88, fontWeight: 900, letterSpacing: '-0.035em', lineHeight: 1 }}
                >
                  {view.winner.name}
                </div>
                <Mono size={44} weight={700} tracking={0}>
                  {view.winner.score}
                </Mono>
              </div>
            </div>
          )}
          <Mono size={26} color="rgba(251,251,251,.8)">
            Top of the board
          </Mono>
        </div>

        <TitleCard
          label="Best Faker"
          background="#FC835E"
          ink="#020E1E"
          title={view.bestFaker?.name ?? '—'}
          value={view.bestFaker ? `${view.bestFaker.points}` : ''}
          reason={view.bestFaker?.reason ?? 'Nobody got away with anything'}
        />
        <TitleCard
          label="Best Sleuth"
          background="#A8F39B"
          ink="#020E1E"
          title={view.bestSleuth?.name ?? '—'}
          value={
            view.bestSleuth
              ? `${view.bestSleuth.points} ${view.bestSleuth.points === 1 ? 'catch' : 'catches'}`
              : ''
          }
          reason={view.bestSleuth?.reason ?? 'Nobody caught anyone'}
        />
      </div>
    </div>
  );
}

function TitleCard({
  label,
  background,
  ink,
  title,
  value,
  reason,
}: {
  label: string;
  background: string;
  ink: string;
  title: string;
  value: string;
  reason: string;
}) {
  return (
    <div
      className="flex flex-col justify-between"
      style={{ background, color: ink, borderRadius: 28, padding: 44, gap: 24 }}
    >
      <Mono size={26} tracking={0.07}>
        {label}
      </Mono>
      <div className="flex flex-col" style={{ gap: 8 }}>
        <div style={{ fontSize: 62, fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1 }}>
          {title}
        </div>
        <Mono size={32} weight={700} tracking={0}>
          {value}
        </Mono>
      </div>
      <Mono size={22} tracking={0.05}>
        {reason}
      </Mono>
    </div>
  );
}
