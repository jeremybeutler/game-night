import { audio } from './audio';

/**
 * The narrator.
 *
 * Uses the browser's speech synthesis, which is the only voice available
 * without shipping audio files or paying a TTS service per round. Quality
 * varies enormously by browser, and that matters more than anything else here:
 *
 *   - **Edge** exposes Microsoft's neural voices ("Ryan Online (Natural)",
 *     "Andrew", "Guy"). These are genuinely good — close to recorded VO.
 *   - **Chrome** exposes Google's network voices. Decent.
 *   - Everything else falls back to the legacy SAPI voices (David, Zira,
 *     Mark), which sound like a 2005 satnav.
 *
 * So the narrator **ranks what is available and defaults itself off when the
 * best voice on offer is a legacy one**. A robotic narrator is worse than no
 * narrator; it is the difference between a host and a smoke alarm. The toggle
 * is still there for anyone who disagrees.
 *
 * On the writing: this is a host, not a heckler. Most lines explain what to
 * do, said once so they never nag. Jokes are occasional and land on genuinely
 * notable outcomes — a shutout, a Faker nobody caught — rather than firing
 * after every single result, which is what makes a narrator exhausting.
 */

const STORAGE_KEY = 'gn:narrator';
/** Nothing new within this of the last line. Generous: silence is fine. */
const COOLDOWN_MS = 4_000;

let voice: SpeechSynthesisVoice | null = null;
let voiceQuality = 0;
let enabled: boolean | null = null;
let lastSpokeAt = 0;

/** Lines already used, per bank, so nothing repeats until a bank is spent. */
const used = new Map<string, Set<number>>();
/** Banks marked `once` that have already been heard this game. */
const spent = new Set<string>();
/** When each bank last spoke, so one category cannot dominate. */
const bankLastUsed = new Map<string, number>();
/** A category has to sit out this long before it can be heard again. */
const BANK_COOLDOWN_MS = 70_000;

function supported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/* ------------------------------------------------------------------ voice */

/**
 * Score a voice. Anything at or above `GOOD_ENOUGH` is a voice we are happy
 * to hand a room full of people; below that, the narrator stays off unless
 * somebody explicitly turns it on.
 */
const GOOD_ENOUGH = 60;

function score(v: SpeechSynthesisVoice): number {
  if (!v.lang.toLowerCase().startsWith('en')) return -1000;
  let n = 0;
  // Edge's neural voices are the best thing available in a browser.
  if (/natural/i.test(v.name)) n += 100;
  if (/online/i.test(v.name)) n += 60;
  if (/google/i.test(v.name)) n += 60;
  // Network voices are almost always the better ones.
  if (!v.localService) n += 30;
  // A drier, lower voice suits the register better than a bright one.
  if (/\b(ryan|guy|andrew|brian|daniel|christopher|eric)\b/i.test(v.name)) n += 25;
  // The legacy SAPI set. Functional, but nobody would call it a performance.
  if (/\b(david|zira|mark|hazel|susan)\b/i.test(v.name)) n -= 60;
  return n;
}

function pickVoice(): void {
  if (!supported()) return;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;
  for (const v of voices) {
    const s = score(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  voice = best;
  voiceQuality = bestScore;

  // First run only: adopt the quality verdict as the default.
  if (enabled === null) enabled = voiceQuality >= GOOD_ENOUGH;
}

function loadPreference(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) enabled = raw === 'on';
  } catch {
    /* private mode; fall back to the quality verdict */
  }
}

if (supported()) {
  loadPreference();
  pickVoice();
  window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
}

/* ------------------------------------------------------------------ lines */

type Vars = Record<string, string | number>;

interface Bank {
  lines: string[];
  /** Say at most once per game. Used for anything explaining the rules. */
  once?: boolean;
  /** Probability of speaking at all. Colour lines are deliberately rare. */
  chance?: number;
}

/**
 * The script.
 *
 * Guidance is plain and useful; colour is dry and infrequent. Nothing here
 * tries to be zany, because a narrator straining for a laugh every thirty
 * seconds is the fastest way to make people mute it.
 */
const BANKS: Record<string, Bank> = {
  /* ---------------------------------------------------------- lobby ---- */
  'lobby.join': {
    chance: 0.5,
    lines: ['{name} is in.', 'Welcome, {name}.', '{name} joins us.'],
  },
  'lobby.waiting': {
    chance: 0.7,
    lines: [
      'The code is on the screen whenever you are ready.',
      'Still room for more.',
      'No rush. Some rush.',
    ],
  },

  /* ------------------------------------------------- how to play ------- */
  'game.vibelash': {
    once: true,
    lines: [
      'Vibelash. You will each get a prompt on your phone. Write the funniest answer you can, then vote on everyone else.',
    ],
  },
  'game.vibinit': {
    once: true,
    lines: [
      'Vibin It. Everyone gets a prompt and acts it out at the same time. Almost everyone.',
    ],
  },
  'game.trivia': {
    once: true,
    lines: [
      'Friend trivia. You wrote these questions yourselves. Now we find out who was paying attention.',
    ],
  },

  'vibelash.write': {
    once: true,
    lines: ['Check your phone. You have a prompt, and eighty characters to work with.'],
  },
  'vibelash.matchup': {
    once: true,
    lines: ['Two answers, one prompt. Vote for the better one. You cannot vote for your own.'],
  },
  'vibelash.waiting': {
    chance: 0.5,
    lines: ['Still waiting on {names}.', 'We need {names}.'],
  },

  'vibinit.hands': { once: true, lines: ['Hands up if it is true. Watch each other.'] },
  'vibinit.fingers': { once: true, lines: ['Zero to five, on your fingers. No explaining.'] },
  'vibinit.point': { once: true, lines: ['Point at one person. Commit to it.'] },
  'vibinit.discuss': {
    once: true,
    lines: ['Talk it out. One of you had a different prompt.'],
  },
  'vibinit.vote': {
    once: true,
    lines: ['Lock in who you think was faking. Nobody sees a vote until everyone is in.'],
  },

  'trivia.collect': {
    once: true,
    lines: ['Write two questions about yourself. One true answer, two lies.'],
  },
  'trivia.question': {
    chance: 0.55,
    lines: ['This one is about {name}.', 'A question about {name}. {name}, say nothing.'],
  },

  /* --------------------------------------------------------- colour ---- */
  'vibelash.shutout': {
    chance: 0.45,
    lines: [
      '{loser} did not get a single vote. It happens.',
      'A clean sweep for {winner}.',
    ],
  },
  'vibelash.squeaker': {
    chance: 0.45,
    lines: ['One vote in it.', '{a} to {b}. Nothing between them, really.'],
  },
  'vibelash.tie': { chance: 0.8, lines: ['Dead even. Nobody is happy.'] },
  'vibelash.blowout': {
    chance: 0.35,
    lines: ['{winner}, comfortably.', '{a} to {b}. Not close.'],
  },
  'vibelash.filler': {
    chance: 0.7,
    lines: ['One of those was written by the clock, and it still got votes.'],
  },

  'vibinit.caught': {
    chance: 0.6,
    lines: ['Caught.', 'You got them. {faker} never really settled.'],
  },
  'vibinit.gotAway': {
    chance: 0.85,
    lines: [
      '{faker} was faking the whole time, and not one of you saw it.',
      '{faker} got away with it completely.',
    ],
  },

  'trivia.allWrong': {
    chance: 0.8,
    lines: ['Nobody got that. Well played, {name}.', 'Not one correct answer. {name} remains a mystery.'],
  },
  'trivia.allRight': {
    chance: 0.6,
    lines: ['Everyone got it. {name}, that was a gift.'],
  },

  interlude: { chance: 0.3, lines: ['{title}.'] },

  'final.winner': {
    chance: 1,
    lines: ['{winner} takes it, with {score}.', 'That is the night. {winner} wins.'],
  },
};

function fill(template: string, vars: Vars): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));
}

function choose(bank: string, lines: string[]): string {
  let seen = used.get(bank);
  if (!seen || seen.size >= lines.length) {
    seen = new Set<number>();
    used.set(bank, seen);
  }
  const free = lines.map((_, i) => i).filter((i) => !seen!.has(i));
  const index = free[Math.floor(Math.random() * free.length)]!;
  seen.add(index);
  return lines[index]!;
}

/* -------------------------------------------------------------------- api */

export const narrator = {
  isEnabled(): boolean {
    return !!enabled && supported();
  },

  isSupported(): boolean {
    return supported();
  },

  /** Is the best available voice one worth listening to? */
  hasGoodVoice(): boolean {
    return voiceQuality >= GOOD_ENOUGH;
  },

  voiceName(): string | null {
    return voice?.name ?? null;
  },

  setEnabled(next: boolean): void {
    enabled = next;
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      /* private mode; the preference just won't persist */
    }
    if (!next) narrator.stop();
  },

  stop(): void {
    if (supported()) window.speechSynthesis.cancel();
  },

  /** New game: the rules are worth explaining again. */
  resetGame(): void {
    spent.clear();
    bankLastUsed.clear();
  },

  /** `force` skips the dice — for lines that must land, like a game's rules. */
  say(bankName: string, vars: Vars = {}, force = false): void {
    if (!enabled || !supported() || !audio.isEnabled()) return;

    const bank = BANKS[bankName];
    if (!bank || bank.lines.length === 0) return;

    const now = Date.now();

    // The global cooldown is checked FIRST. Checking it after marking a
    // `once` bank as spent would burn the line without ever speaking it —
    // which is exactly how the rules for a game went missing.
    if (now - lastSpokeAt < COOLDOWN_MS) return;

    if (bank.once) {
      if (spent.has(bankName)) return;
    } else {
      // Per-category cooldown. Individual lines already rotate, but without
      // this a run of similar outcomes — five shutouts in a row — means five
      // shutout jokes in a row, which is how a narrator starts sounding like
      // a broken toy.
      const lastUse = bankLastUsed.get(bankName) ?? -Infinity;
      if (now - lastUse < BANK_COOLDOWN_MS) return;
      if (!force && bank.chance !== undefined && Math.random() > bank.chance) return;
    }

    const text = fill(choose(bankName, bank.lines), vars).trim();
    if (!text) return;

    lastSpokeAt = now;
    bankLastUsed.set(bankName, now);
    if (bank.once) spent.add(bankName);
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    // Just under natural pace, slightly low. Reads as dry rather than perky.
    utterance.rate = 1.02;
    utterance.pitch = 0.95;
    utterance.volume = 1;

    // Hold the music down for roughly the length of the line.
    audio.duckFor(Math.min(8, Math.max(1.5, text.length / 12)));
    window.speechSynthesis.speak(utterance);
  },
};
