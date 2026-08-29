import type { GameFrame, PhoneView } from '@gn/shared';
import { PhoneShell } from '../../design/PhoneShell';
import { useGameAction } from '../../hooks/useGameAction';
import { PhoneIdle } from './PhoneIdle';
import { PhoneVibelashVote, PhoneVibelashWrite } from './vibelash/PhoneVibelash';

interface PhoneGameProps {
  frame: GameFrame<PhoneView>;
}

/** One exhaustive switch for every phone game screen. */
export function PhoneGame({ frame }: PhoneGameProps) {
  const { view, accent, gameName, chrome, timer } = frame;
  const send = useGameAction();

  const label = timerLabelFor(view.kind);

  return (
    <PhoneShell
      accent={accent}
      gameName={gameName}
      chrome={chrome}
      timer={timer}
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
    default:
      return undefined;
  }
}
