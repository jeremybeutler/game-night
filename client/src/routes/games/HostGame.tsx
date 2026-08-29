import type { GameFrame, HostView } from '@gn/shared';
import { HostShell } from '../../design/HostShell';
import { useGameAction } from '../../hooks/useGameAction';
import { Mono } from '../../design/Mono';
import { ScoreboardScreen } from './Scoreboard';
import {
  ScoreRail,
  VibelashMatchup,
  VibelashReveal,
  VibelashWrite,
} from './vibelash/HostVibelash';
import {
  VibinitCue,
  VibinitDiscuss,
  VibinitIntro,
  VibinitReveal,
  VibinitTitles,
  VibinitVoting,
} from './vibinit/HostVibinit';
import { TriviaCollect, TriviaQuestion, TriviaReveal } from './trivia/HostTrivia';
import { Interlude } from './Interlude';

interface HostGameProps {
  frame: GameFrame<HostView>;
  roomCode: string;
}

/**
 * One exhaustive switch for every host game screen.
 *
 * Adding a game adds cases here and nowhere else — the shell, the timer, and
 * the scoreboard are already shared, which is the whole point of the frame
 * envelope.
 */
export function HostGame({ frame, roomCode }: HostGameProps) {
  const { view, accent, gameName, chrome, timer } = frame;
  const send = useGameAction();

  // The scoreboard carries its own chrome (brand mark, no game badge), so it
  // renders outside the shell rather than inside it.
  if (view.kind === 'scoreboard') {
    return (
      <ScoreboardScreen
        headline={view.headline}
        standings={view.standings}
        chrome={chrome}
        roomCode={roomCode}
        isSessionFinal={view.isSessionFinal}
      />
    );
  }

  /**
   * Reveal screens are timed, but the mock deliberately drops the bar there
   * and says "Next matchup in 5…" in words instead — a result screen is
   * something to read, not a deadline to race. Suppressing the timer keeps
   * that, without the copy and a bar saying the same thing twice.
   */
  const barless = new Set([
    'vibelash.reveal',
    // Vibin' It intro, discussion, reveal and titles all carry their own
    // treatment: the discussion timer IS the screen, and the cue is a
    // starting gun rather than a progress bar.
    'vibinit.intro',
    'vibinit.discuss',
    'vibinit.reveal',
    'vibinit.titles',
    'trivia.reveal',
    // The interlude counts down in words, like the reveals it follows.
    'interlude',
  ]);

  const shell = (body: React.ReactNode, footerLeft?: React.ReactNode, footerHeight?: number) => (
    <HostShell
      accent={accent}
      gameName={gameName}
      chrome={chrome}
      roomCode={roomCode}
      timer={barless.has(view.kind) ? null : timer}
      {...(footerLeft !== undefined ? { footerLeft } : {})}
      {...(footerHeight !== undefined ? { footerHeight } : {})}
    >
      {body}
    </HostShell>
  );

  switch (view.kind) {
    case 'vibelash.write':
      return shell(<VibelashWrite view={view} />, <ScoreRail view={view} />, 170);

    case 'vibelash.matchup':
      return shell(
        <VibelashMatchup view={view} />,
        <Mono size={34} color="var(--color-pale)">
          {view.votesIn} of {view.voterCount} votes in
        </Mono>,
      );

    case 'vibelash.reveal':
      return shell(<VibelashReveal view={view} />);

    // The cue fills the whole stage: no header, no footer, no bar.
    case 'vibinit.cue':
      return <VibinitCue view={view} accent={accent} timer={timer} />;

    case 'vibinit.intro':
      return shell(<VibinitIntro view={view} accent={accent} />);

    case 'vibinit.discuss':
      return shell(<VibinitDiscuss view={view} timer={timer} />);

    case 'vibinit.voting':
      return shell(<VibinitVoting view={view} accent={accent} />);

    case 'vibinit.reveal':
      return shell(<VibinitReveal view={view} accent={accent} />);

    case 'vibinit.titles':
      return shell(<VibinitTitles view={view} accent={accent} />);

    case 'trivia.collect':
      return shell(
        <TriviaCollect
          view={view}
          accent={accent}
          onStart={() => send({ type: 'host.advance' })}
        />,
      );

    case 'trivia.question':
      return shell(
        <TriviaQuestion view={view} accent={accent} />,
        <Mono size={34} color="var(--color-pale)">
          {view.guessesIn} of {view.guesserCount} guesses in · {view.subjectName} sits out
        </Mono>,
      );

    case 'trivia.reveal':
      return shell(<TriviaReveal view={view} accent={accent} />);

    case 'interlude':
      return shell(<Interlude view={view} accent={accent} timer={timer} />);

    default:
      return shell(
        <div className="flex flex-1 items-center justify-center">
          <Mono size={36} color="var(--color-meta)">
            Loading…
          </Mono>
        </div>,
      );
  }
}
