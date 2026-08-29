import type { GameFrame, PhoneView } from '@gn/shared';
import { PhoneShell } from '../../design/PhoneShell';
import { useGameAction } from '../../hooks/useGameAction';
import { PhoneIdle } from './PhoneIdle';
import { PhoneVibelashVote, PhoneVibelashWrite } from './vibelash/PhoneVibelash';
import {
  PhoneVibinitDiscuss,
  PhoneVibinitPrompt,
  PhoneVibinitVote,
} from './vibinit/PhoneVibinit';
import {
  PhoneTriviaCollect,
  PhoneTriviaGuess,
  PhoneTriviaSitOut,
} from './trivia/PhoneTrivia';

interface PhoneGameProps {
  frame: GameFrame<PhoneView>;
}

/** One exhaustive switch for every phone game screen. */
export function PhoneGame({ frame }: PhoneGameProps) {
  const { view, accent, gameName, chrome, timer } = frame;
  const send = useGameAction();

  const label = timerLabelFor(view.kind);
  // These screens render the countdown themselves, in their own designed
  // treatment, so the shell must not also draw a bar above them.
  const ownTimer = view.kind === 'vibinit.prompt' || view.kind === 'vibinit.discuss';

  return (
    <PhoneShell
      accent={accent}
      gameName={gameName}
      chrome={chrome}
      timer={ownTimer ? null : timer}
      {...(label ? { timerLabel: label } : {})}
    >
      {renderBody()}
    </PhoneShell>
  );

  function renderBody() {
    switch (view.kind) {
      case 'vibelash.write':
        return (
          <PhoneVibelashWrite
            view={view}
            accent={accent}
            onSend={(text) => send({ type: 'vibelash.answer', text })}
          />
        );

      case 'vibelash.vote':
        return (
          <PhoneVibelashVote
            view={view}
            accent={accent}
            onVote={(slot) => send({ type: 'vibelash.vote', slot })}
          />
        );

      case 'vibinit.prompt':
        return (
          <PhoneVibinitPrompt
            view={view}
            accent={accent}
            timer={timer}
            showCue={frame.phase === 'cue'}
          />
        );

      case 'vibinit.discuss':
        return <PhoneVibinitDiscuss timer={timer} />;

      case 'vibinit.vote':
        return (
          <PhoneVibinitVote
            view={view}
            accent={accent}
            onVote={(targetId) => send({ type: 'vibinit.vote', targetId })}
          />
        );

      case 'trivia.collect':
        return (
          <PhoneTriviaCollect
            view={view}
            accent={accent}
            onSubmit={(input) => send({ type: 'trivia.submit', ...input })}
            onTyping={() => send({ type: 'trivia.typing' })}
          />
        );

      case 'trivia.guess':
        return (
          <PhoneTriviaGuess
            view={view}
            accent={accent}
            onGuess={(optionId) => send({ type: 'trivia.guess', optionId })}
          />
        );

      case 'trivia.sitout':
        return (
          <PhoneTriviaSitOut
            view={view}
            accent={accent}
            subjectInitial={view.initial}
          />
        );

      case 'idle':
        return <PhoneIdle view={view} />;

      default:
        return (
          <PhoneIdle
            view={{ kind: 'idle', headline: 'Hang on.', sub: 'Watch the big screen.' }}
          />
        );
    }
  }
}

/** The Space Mono label left of the countdown, per screen. */
function timerLabelFor(kind: PhoneView['kind']): string | undefined {
  switch (kind) {
    case 'vibelash.write':
      return 'Time to write';
    case 'vibelash.vote':
      return 'Vote now';
    case 'vibinit.vote':
      return 'Who was faking?';
    case 'trivia.collect':
      return 'Build your question';
    case 'trivia.guess':
      return 'Guess';
    case 'trivia.sitout':
      return 'Others are guessing';
    default:
      return undefined;
  }
}
