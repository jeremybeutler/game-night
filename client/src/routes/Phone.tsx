import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { normalizeRoomCode } from '@gn/shared';
import { usePlayerRoom } from '../hooks/usePlayerRoom';
import { useServerWake } from '../hooks/useServerWake';
import { usePhoneFrame } from '../hooks/useGameFrame';
import { usePhoneAudio } from '../hooks/useGameAudio';
import { PhoneJoin } from './PhoneJoin';
import { PhoneWaiting } from './PhoneWaiting';
import { PhoneGame } from './games/PhoneGame';

/**
 * The phone container. A returning player never sees the join form —
 * `usePlayerRoom` replays the stored session on connect and lands straight
 * back wherever the room currently is, mid-game included.
 */
export function Phone() {
  const room = usePlayerRoom();
  const wake = useServerWake(room.connected);
  const frame = usePhoneFrame();
  usePhoneAudio(frame);
  const [params] = useSearchParams();
  // Prefilled from the QR link on the host screen, so a scan only needs a name.
  const [code, setCode] = useState(() => normalizeRoomCode(params.get('code') ?? ''));
  const [name, setName] = useState('');

  const seated = room.status === 'joined' && room.snapshot && room.self;
  const inGame = seated && room.snapshot!.phase === 'in-game' && frame;

  return (
    <div className="flex min-h-dvh w-full flex-col">
      <div className="mx-auto flex w-full flex-1 flex-col" style={{ maxWidth: 430 }}>
        {inGame ? (
          <PhoneGame frame={frame!} />
        ) : seated ? (
          <PhoneWaiting
            snapshot={room.snapshot!}
            self={room.self!}
            connected={room.connected}
            reconnected={room.reconnected}
            onLeave={() => void room.leave()}
          />
        ) : (
          <PhoneJoin
            code={code}
            name={name}
            onCode={setCode}
            onName={setName}
            onSubmit={() => void room.join(code, name)}
            busy={room.status === 'joining'}
            connected={room.connected}
            wake={wake}
            error={room.error}
            roomEnded={room.roomEnded}
            displayUrl={location.host}
          />
        )}
      </div>
    </div>
  );
}
