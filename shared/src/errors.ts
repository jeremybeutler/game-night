/**
 * Every failure the room layer can produce, as a closed set of codes.
 *
 * Codes are the contract; `message` is a human-readable default that clients
 * are free to override with their own copy. Clients switch on `code`, never on
 * message text.
 */
export const ERROR_CODES = {
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  ROOM_FULL: 'ROOM_FULL',
  ROOM_CLOSED: 'ROOM_CLOSED',
  NAME_TAKEN: 'NAME_TAKEN',
  INVALID_NAME: 'INVALID_NAME',
  INVALID_CODE: 'INVALID_CODE',
  INVALID_SESSION: 'INVALID_SESSION',
  NOT_IN_ROOM: 'NOT_IN_ROOM',
  NOT_HOST: 'NOT_HOST',
  ALREADY_JOINED: 'ALREADY_JOINED',
  RATE_LIMITED: 'RATE_LIMITED',
  NO_GAME_MODE: 'NO_GAME_MODE',
  UNKNOWN_GAME_MODE: 'UNKNOWN_GAME_MODE',
  INTERNAL: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface AppError {
  code: ErrorCode;
  message: string;
}

const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  ROOM_NOT_FOUND: "That room code doesn't exist.",
  ROOM_FULL: 'That room is full.',
  ROOM_CLOSED: 'That room has closed.',
  NAME_TAKEN: 'Someone in this room is already using that name.',
  INVALID_NAME: 'Pick a name between 1 and 16 characters.',
  INVALID_CODE: 'Room codes are 4 letters.',
  INVALID_SESSION: "We couldn't restore your session.",
  NOT_IN_ROOM: "You're not in a room.",
  NOT_HOST: 'Only the host can do that.',
  ALREADY_JOINED: "You're already in this room on another screen.",
  RATE_LIMITED: 'Slow down a moment, then try again.',
  NO_GAME_MODE: 'No game is running right now.',
  UNKNOWN_GAME_MODE: "That game mode isn't available.",
  INTERNAL: 'Something went wrong on our end.',
};

export function appError(code: ErrorCode, message?: string): AppError {
  return { code, message: message ?? DEFAULT_MESSAGES[code] };
}

/**
 * Result envelope for every request/response (acknowledgement) event.
 * Errors are values, not exceptions — a socket ack has nowhere to throw to.
 */
export type Ok<T> = { ok: true; data: T };
export type Err = { ok: false; error: AppError };
export type Result<T> = Ok<T> | Err;

export const ok = <T>(data: T): Ok<T> => ({ ok: true, data });
export const err = (code: ErrorCode, message?: string): Err => ({
  ok: false,
  error: appError(code, message),
});
