import { randomInt } from 'node:crypto';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@gn/shared';

/**
 * Generate a code that isn't already taken.
 *
 * The space is 331,776 and rooms are short-lived, so collisions are rare; we
 * still retry rather than trust that. `randomInt` (CSPRNG) keeps codes from
 * being guessable in sequence — the code is the only thing gating entry.
 */
export function generateRoomCode(isTaken: (code: string) => boolean): string {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
      code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
    }
    if (!isTaken(code)) return code;
  }
  // 100 consecutive collisions means the space is effectively exhausted.
  throw new Error('Unable to allocate a unique room code');
}
