import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { normalizeRoomCode } from '@gn/shared';
import { usePlayerRoom } from '../hooks/usePlayerRoom';
import { useServerWake } from '../hooks/useServerWake';
import { PhoneJoin } from './PhoneJoin';
import { PhoneWaiting } from './PhoneWaiting';

/**
 * The phone container. A returning player never sees the join form —
 * `usePlayerRoom` replays the stored session on connect and lands straight in
 * the lobby.
 */
export function Phone() {
  const room = usePlayerRoom();
  const wake = useServerWake(room.connected);
  const [params] = useSearchParams();
  // Prefilled from the QR link on the host screen, so a scan only needs a name.
  const [code, setCode] = useState(() => normalizeRoomCode(params.get('code') ?? ''));
  const [name, setName] = useState('');

  const inLobby = room.status === 'joined' && room.snapshot && room.self;

  return (
    <div className="flex min-h-dvh w-full flex-col">
      <div className="mx-auto flex w-full flex-1 flex-col" style={{ maxWidth: 430 }}>
        {inLobby ? (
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
