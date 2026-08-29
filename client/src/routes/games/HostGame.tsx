import type { GameFrame, HostView } from '@gn/shared';
import { HostShell } from '../../design/HostShell';
import { Mono } from '../../design/Mono';
import { ScoreboardScreen } from './Scoreboard';
import {
  ScoreRail,
  VibelashMatchup,
  VibelashReveal,
  VibelashWrite,
} from './vibelash/HostVibelash';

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
  const barless = new Set(['vibelash.reveal']);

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
