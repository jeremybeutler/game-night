/**
 * Phone haptics.
 *
 * The point of this is one line in the design: "Watch the big screen. We'll
 * buzz you when it's your turn." At a real party the phone is face-down on a
 * table next to six other phones, the room is loud, and a sound cue is easy to
 * miss. A buzz is the only channel that reliably reaches someone who is not
 * looking at their screen.
 *
 * Deliberately independent of the sound toggle. Muting the room is exactly the
 * situation where the buzz matters most, so tying the two together would
 * remove the feedback precisely when it is doing the most work.
 *
 * **Android only, in practice.** `navigator.vibrate` is unsupported on iOS
 * Safari and always will be, so this degrades to nothing there rather than
 * pretending. Everything else in the app still works; iPhone users get the
 * sound cue and the screen.
 */

const STORAGE_KEY = 'gn:haptics';

/** Patterns are in milliseconds: [buzz, pause, buzz, ...]. */
const PATTERNS = {
  /** Something new needs you. The one that matters most. */
  nudge: [45, 60, 45],
  /** A tap registered. Barely there — confirmation, not celebration. */
  tick: [12],
  /** Answer or vote committed. */
  commit: [28],
  /** Vibin' It: act NOW. Long enough to feel through a pocket. */
  cue: [90, 50, 90, 50, 180],
  /** Time is nearly up and you still have not answered. */
  hurry: [30, 45, 30],
} as const;

export type HapticPattern = keyof typeof PATTERNS;

let enabled = read();

function read(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function available(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  );
}

export const haptics = {
  isSupported(): boolean {
    return available();
  },

  isEnabled(): boolean {
    return enabled && available();
  },

  setEnabled(next: boolean): void {
    enabled = next;
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      /* private mode; the preference just won't persist */
    }
    if (!next) haptics.stop();
  },

  buzz(pattern: HapticPattern): void {
    if (!enabled || !available()) return;
    try {
      navigator.vibrate(PATTERNS[pattern] as unknown as number[]);
    } catch {
      // Some browsers throw if the page has never been interacted with.
      // A missing buzz is not worth breaking a round over.
    }
  },

  stop(): void {
    if (!available()) return;
    try {
      navigator.vibrate(0);
    } catch {
      /* ignore */
    }
  },
};
