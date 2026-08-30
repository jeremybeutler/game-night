/**
 * The whole audio layer: sound effects, adaptive music, ducking.
 *
 * Everything is synthesised with WebAudio. No files, no licensing, no network
 * fetch on a cold start — which matters when the free tier has just spent 40
 * seconds waking up and the room is already impatient.
 *
 * Two rules shape the design:
 *
 *  1. **Music is host-only.** Twelve phones each playing a background loop,
 *     none of them in sync, would be unbearable. Phones get short UI ticks for
 *     their own taps and nothing else.
 *  2. **Nothing starts without a gesture.** Browsers suspend audio until the
 *     user interacts, so the context is resumed on the first pointer event and
 *     the engine stays silent-but-valid until then.
 */

export type MusicTrack = 'lobby' | 'vibelash' | 'vibinit' | 'trivia';
/** 0 idle · 1 warm · 2 action · 3 crunch. */
export type Intensity = 0 | 1 | 2 | 3;
export type AudioRole = 'host' | 'phone';

const STORAGE_KEY = 'gn:sound';

/* ------------------------------------------------------------------ graph */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;

let role: AudioRole = 'host';
let enabled = readPreference();
let musicVolume = 0.32;

function readPreference(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? true : raw === 'on';
  } catch {
    return true;
  }
}

function graph(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = musicVolume;
    musicBus.connect(master);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.9;
    sfxBus.connect(master);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

const mtof = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

interface OscOpts {
  midi: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  glideTo?: number;
  cutoff?: number;
  attack?: number;
  bus?: GainNode | null;
}

function osc(t: number, o: OscOpts): void {
  const a = ctx;
  if (!a) return;
  const bus = o.bus ?? musicBus;
  if (!bus) return;
  const node = a.createOscillator();
  const g = a.createGain();
  node.type = o.type ?? 'sine';
  node.frequency.setValueAtTime(mtof(o.midi), t);
  if (o.glideTo) node.frequency.exponentialRampToValueAtTime(mtof(o.glideTo), t + o.dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain ?? 0.2), t + (o.attack ?? 0.008));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  let tail: AudioNode = node;
  if (o.cutoff) {
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.cutoff;
    f.Q.value = 3;
    node.connect(f);
    tail = f;
  }
  tail.connect(g).connect(bus);
  node.start(t);
  node.stop(t + o.dur + 0.05);
}

interface NoiseOpts {
  dur?: number;
  cutoff?: number;
  type?: BiquadFilterType;
  gain?: number;
  q?: number;
  bus?: GainNode | null;
}

function noise(t: number, o: NoiseOpts = {}): void {
  const a = ctx;
  const bus = o.bus ?? musicBus;
  if (!a || !bus) return;
  const dur = o.dur ?? 0.07;
  const buf = a.createBuffer(1, Math.max(1, Math.ceil(a.sampleRate * dur)), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2);
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = o.type ?? 'highpass';
  f.frequency.value = o.cutoff ?? 8000;
  f.Q.value = o.q ?? 0.8;
  const g = a.createGain();
  g.gain.value = o.gain ?? 0.1;
  src.connect(f).connect(g).connect(bus);
  src.start(t);
}

/* ------------------------------------------------------------------ kit */

const bassVoice = (t: number, m: number, dur: number, gain = 0.5): void =>
  osc(t, { midi: m, dur, type: 'triangle', gain, cutoff: 560 });
const marimba = (t: number, m: number, gain = 0.2): void =>
  osc(t, { midi: m, dur: 0.3, type: 'sine', gain, glideTo: m - 0.2, attack: 0.005 });

function ep(t: number, m: number, dur: number, gain = 0.15): void {
  osc(t, { midi: m, dur, type: 'sine', gain });
  osc(t, { midi: m + 0.08, dur, type: 'sine', gain: gain * 0.55 });
  osc(t, { midi: m + 12, dur: 0.1, type: 'sine', gain: gain * 0.3, attack: 0.004 });
}

const kick = (t: number, g = 0.6): void =>
  osc(t, { midi: 43, dur: 0.2, type: 'sine', gain: g, glideTo: 26, attack: 0.003 });
const snare = (t: number, g = 0.2): void => {
  noise(t, { dur: 0.13, cutoff: 1900, type: 'bandpass', gain: g, q: 1.1 });
  osc(t, { midi: 62, dur: 0.08, type: 'triangle', gain: g * 0.4 });
};
const clap = (t: number, g = 0.17): void =>
  [0, 0.011, 0.023].forEach((d) =>
    noise(t + d, { dur: 0.1, cutoff: 1700, type: 'bandpass', gain: g * 0.75, q: 1.3 }),
  );
const rim = (t: number, g = 0.15): void =>
  noise(t, { dur: 0.05, cutoff: 2600, type: 'bandpass', gain: g, q: 2.4 });
const hat = (t: number, g = 0.07): void => noise(t, { dur: 0.035, cutoff: 9000, gain: g });
const ohat = (t: number, g = 0.09): void => noise(t, { dur: 0.17, cutoff: 8000, gain: g });
const shake = (t: number, g = 0.05): void => noise(t, { dur: 0.05, cutoff: 6500, gain: g });
const tamb = (t: number, g = 0.06): void => noise(t, { dur: 0.07, cutoff: 10500, gain: g });
const ride = (t: number, g = 0.05): void => noise(t, { dur: 0.3, cutoff: 7000, gain: g });
const tom = (t: number, m: number, g = 0.3): void =>
  osc(t, { midi: m, dur: 0.18, type: 'sine', gain: g, glideTo: m - 7, attack: 0.004 });

/* --------------------------------------------------------------- tracks */

type Flavour = 'lounge' | 'funk' | 'tense' | 'bounce';

interface TrackSpec {
  bpm: number;
  swing: number;
  flavour: Flavour;
  /** [bass root midi, electric-piano voicing]. One chord per bar. */
  chords: Array<[number, number[]]>;
  lead: number[];
  leadInst: (t: number, midi: number, gain?: number) => void;
}

const TRACKS: Record<MusicTrack, TrackSpec> = {
  lobby: {
    bpm: 106, swing: 0.58, flavour: 'lounge',
    chords: [[36, [64, 67, 71, 74]], [33, [64, 67, 72, 76]], [38, [65, 69, 72, 76]], [31, [65, 69, 71, 76]]],
    lead: [72, 74, 76, 79, 81],
    // The lead slot is (t, midi, gain); the piano wants a length, so bind one.
    leadInst: (t, m, gain) => ep(t, m, 0.42, gain ?? 0.15),
  },
  vibelash: {
    bpm: 118, swing: 0.6, flavour: 'funk',
    chords: [[28, [62, 66, 71, 74]], [33, [64, 67, 70, 74]], [28, [62, 66, 71, 74]], [30, [63, 67, 70, 73]]],
    lead: [74, 76, 79, 81, 83], leadInst: marimba,
  },
  vibinit: {
    bpm: 100, swing: 0.55, flavour: 'tense',
    chords: [[33, [64, 69, 72, 76]], [33, [64, 69, 72, 76]], [29, [64, 69, 71, 75]], [29, [64, 69, 71, 75]]],
    lead: [69, 72, 74, 76, 79], leadInst: marimba,
  },
  trivia: {
    bpm: 124, swing: 0.57, flavour: 'bounce',
    chords: [[29, [69, 72, 76, 79]], [34, [69, 74, 77, 81]], [31, [70, 74, 77, 81]], [36, [69, 72, 76, 78]]],
    lead: [77, 79, 81, 84, 86], leadInst: marimba,
  },
};

/**
 * Percussion, shared by all four tracks.
 *
 * Energy comes from subdivision, never from tempo: hats move quarters →
 * eighths → sixteenths as intensity rises. Changing BPM mid-game is the thing
 * that actually sounds broken, so the loop position and tempo stay continuous
 * the whole way through a game.
 */
function groove(t: number, inBar: number, level: Intensity, flavour: Flavour): void {
  if (level === 0) {
    if (inBar % 4 === 0) hat(t, 0.05);
  } else if (level === 1) {
    if (inBar % 2 === 0) hat(t, 0.065);
  } else {
    hat(t, level >= 3 ? 0.06 : 0.05);
  }
  if (level >= 3 && inBar === 14) ohat(t, 0.1);
  if (level >= 3 && inBar % 2 === 0) ride(t, 0.035);

  if (level >= 1) {
    if (flavour === 'funk') {
      if (inBar === 0 || inBar === 6 || inBar === 10) kick(t, 0.55);
      if (level >= 3 && inBar === 14) kick(t, 0.4);
    } else if (flavour === 'bounce') {
      if (inBar % 4 === 0) kick(t, 0.5);
    } else if (flavour === 'tense') {
      if (inBar === 0) kick(t, 0.5);
      if (level >= 2 && inBar === 10) kick(t, 0.36);
    } else {
      if (inBar === 0 || inBar === 8) kick(t, 0.45);
      if (level >= 2 && inBar === 11) kick(t, 0.3);
    }
  }

  if (level >= 1 && (inBar === 4 || inBar === 12)) {
    if (level === 1) rim(t, 0.16);
    else if (level === 2) snare(t, 0.2);
    else {
      snare(t, 0.22);
      clap(t, 0.16);
    }
  }
  // Ghost notes: what gives the groove its shuffle once it is moving.
  if (level >= 2 && (inBar === 7 || inBar === 15)) snare(t, 0.05);
  if (level >= 2 && inBar % 2 === 1) shake(t, 0.04);
  if (level >= 3) tamb(t, inBar % 4 === 2 ? 0.07 : 0.035);
}

/** One-beat tom fill, played in the bar before a rise so it feels deliberate. */
function fill(t: number, stepDur: number, flavour: Flavour): void {
  const notes = flavour === 'tense' ? [55, 52, 50, 48] : [57, 55, 52, 50];
  notes.forEach((m, i) => tom(t + i * stepDur, m, 0.3 + i * 0.04));
  snare(t + 3 * stepDur, 0.18);
}

/* ------------------------------------------------------------ scheduler */

let track: MusicTrack | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let step = 0;
let nextTime = 0;
let level: Intensity = 0;
let pendingLevel: Intensity = 0;
let fillArmed = false;

const LOOKAHEAD = 0.12;
const TICK_MS = 25;

function scheduleStep(spec: TrackSpec, t: number, s: number, stepDur: number): void {
  const bar = Math.floor(s / 16) % spec.chords.length;
  const chord = spec.chords[bar]!;
  const root = chord[0];
  const voicing = chord[1];
  const inBar = s % 16;

  // Intensity changes land on the bar line so the music lifts, never lurches.
  if (inBar === 0) {
    level = pendingLevel;
    fillArmed = false;
  }
  if (inBar === 12 && pendingLevel > level && !fillArmed) {
    fillArmed = true;
    fill(t, stepDur, spec.flavour);
  }

  groove(t, inBar, level, spec.flavour);

  if (level === 0) {
    if (inBar === 0) bassVoice(t, root, 0.9, 0.42);
  } else if (level === 1) {
    if (inBar === 0) bassVoice(t, root, 0.45, 0.48);
    if (inBar === 8) bassVoice(t, root + 7, 0.3, 0.36);
  } else if (level === 2) {
    if (inBar === 0) bassVoice(t, root, 0.34, 0.5);
    if (inBar === 6) bassVoice(t, root + 7, 0.2, 0.38);
    if (inBar === 10) bassVoice(t, root + 12, 0.2, 0.34);
    if (inBar === 14) bassVoice(t, root + 5, 0.16, 0.3);
  } else {
    // Driving octave pulse — the biggest single lift, with no tempo change.
    if (inBar % 2 === 0) {
      bassVoice(t, inBar % 4 === 0 ? root : root + 12, 0.16, inBar % 4 === 0 ? 0.52 : 0.34);
    }
    if (inBar === 14) bassVoice(t, root + 7, 0.14, 0.34);
  }

  if (level <= 1) {
    if (inBar === 0) voicing.forEach((m, i) => ep(t + i * 0.012, m, 1.5, 0.1));
  } else {
    if (inBar === 2 || inBar === 11) voicing.forEach((m, i) => ep(t + i * 0.006, m, 0.34, 0.15));
    if (level >= 3 && inBar === 7) voicing.forEach((m, i) => ep(t + i * 0.005, m, 0.2, 0.12));
  }

  const density = [0, 0, 0.42, 0.58][level]!;
  if (density > 0 && inBar % 2 === 0) {
    // Deterministic per step: varied, but identical on every loop pass, so it
    // never turns into noise.
    const r = Math.sin(s * 12.9898) * 43758.5453;
    const frac = r - Math.floor(r);
    if (frac < density) {
      spec.leadInst(t, spec.lead[Math.floor((frac * 7919) % spec.lead.length)]!, 0.17);
    }
  }
}

function scheduler(): void {
  const a = ctx;
  if (!a || !track) return;
  const spec = TRACKS[track];
  const stepDur = 60 / spec.bpm / 4;
  while (nextTime < a.currentTime + LOOKAHEAD) {
    const swung = step % 2 === 1 ? (spec.swing - 0.5) * stepDur * 2 : 0;
    scheduleStep(spec, nextTime + swung, step, stepDur);
    nextTime += stepDur;
    step += 1;
  }
}

/* -------------------------------------------------------------- effects */

type SfxName =
  | 'join' | 'submit' | 'lock' | 'tick' | 'warn' | 'cue'
  | 'reveal' | 'roundWin' | 'caught' | 'gotAway' | 'fanfare' | 'tap';

function sfxOsc(t: number, midi: number, dur: number, type: OscillatorType, gain: number): void {
  osc(t, { midi, dur, type, gain, bus: sfxBus });
}

const SFX: Record<SfxName, (t: number) => void> = {
  join: (t) => osc(t, { midi: 71, dur: 0.11, type: 'triangle', gain: 0.22, glideTo: 78, bus: sfxBus }),
  tap: (t) => osc(t, { midi: 84, dur: 0.03, type: 'square', gain: 0.07, bus: sfxBus }),
  submit: (t) => {
    noise(t, { dur: 0.18, cutoff: 2200, gain: 0.1, bus: sfxBus });
    osc(t, { midi: 62, dur: 0.16, type: 'sine', gain: 0.16, glideTo: 74, bus: sfxBus });
  },
  lock: (t) => {
    sfxOsc(t, 81, 0.04, 'square', 0.12);
    sfxOsc(t + 0.02, 62, 0.1, 'sine', 0.18);
  },
  tick: (t) => sfxOsc(t, 86, 0.045, 'square', 0.1),
  warn: (t) => [0, 0.16].forEach((d) => sfxOsc(t + d, 64, 0.1, 'square', 0.12)),
  cue: (t) => {
    [45, 52, 57].forEach((m) => osc(t, { midi: m, dur: 0.42, type: 'sawtooth', gain: 0.13, attack: 0.008, bus: sfxBus }));
    noise(t, { dur: 0.3, cutoff: 900, gain: 0.12, bus: sfxBus });
  },
  reveal: (t) => {
    sfxOsc(t, 72, 0.14, 'triangle', 0.2);
    sfxOsc(t + 0.1, 79, 0.22, 'triangle', 0.2);
  },
  roundWin: (t) => [72, 76, 79].forEach((m, i) => sfxOsc(t + i * 0.085, m, 0.17, 'triangle', 0.19)),
  caught: (t) => {
    sfxOsc(t, 76, 0.12, 'square', 0.16);
    sfxOsc(t + 0.1, 83, 0.26, 'triangle', 0.18);
  },
  gotAway: (t) => osc(t, { midi: 68, dur: 0.4, type: 'sawtooth', gain: 0.16, glideTo: 56, bus: sfxBus }),
  fanfare: (t) => [72, 76, 79, 84, 88].forEach((m, i) => sfxOsc(t + i * 0.1, m, 0.3, 'triangle', 0.2)),
};

/** Drop the music under a cue so it stays legible over the top. */
function duck(seconds: number): void {
  const a = ctx;
  if (!a || !musicBus) return;
  const now = a.currentTime;
  musicBus.gain.cancelScheduledValues(now);
  musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), now);
  musicBus.gain.linearRampToValueAtTime(musicVolume * 0.35, now + 0.08);
  musicBus.gain.setValueAtTime(musicVolume * 0.35, now + seconds);
  musicBus.gain.linearRampToValueAtTime(musicVolume, now + seconds + 0.45);
}

/* ------------------------------------------------------------------ api */

export const audio = {
  /** Phones never play music; only the host screen runs the band. */
  setRole(next: AudioRole): void {
    role = next;
    if (role === 'phone') audio.stopMusic();
  },

  isEnabled(): boolean {
    return enabled;
  },

  setEnabled(next: boolean): void {
    enabled = next;
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      /* private mode — the preference just won't persist */
    }
    if (!next) audio.stopMusic();
  },

  /** Call from a real user gesture, or browsers keep the context suspended. */
  unlock(): void {
    if (!enabled) return;
    graph();
  },

  play(name: SfxName): void {
    if (!enabled) return;
    // Phones only get their own tap feedback; the room's cues belong on the TV.
    if (role === 'phone' && name !== 'tap' && name !== 'lock' && name !== 'submit') return;
    const a = graph();
    if (!a) return;
    SFX[name](a.currentTime + 0.01);
    if (role === 'host' && DUCKING[name]) duck(DUCKING[name]!);
  },

  setMusic(next: MusicTrack | null): void {
    if (role === 'phone' || !enabled) return;
    if (next === track) return;
    const a = graph();
    if (!a || !musicBus) return;

    track = next;
    if (!next) return audio.stopMusic();

    // A different game means a different loop, so restart cleanly at bar one.
    step = 0;
    nextTime = a.currentTime + 0.06;
    musicBus.gain.cancelScheduledValues(a.currentTime);
    musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), a.currentTime);
    musicBus.gain.exponentialRampToValueAtTime(musicVolume, a.currentTime + 0.4);
    if (!timer) timer = setInterval(scheduler, TICK_MS);
  },

  setIntensity(next: Intensity): void {
    pendingLevel = next;
  },

  stopMusic(): void {
    const a = ctx;
    track = null;
    if (a && musicBus) {
      musicBus.gain.cancelScheduledValues(a.currentTime);
      musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), a.currentTime);
      musicBus.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.35);
    }
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    level = 0;
    pendingLevel = 0;
  },

  /** Hold the music down for a moment — used while the narrator talks. */
  duckFor(seconds: number): void {
    if (role === 'phone' || !enabled) return;
    if (!graph()) return;
    duck(seconds);
  },

  /**
   * Silence the bed entirely, for the Vibin' It starting gun. A groove playing
   * underneath fights a countdown the whole room has to act on.
   */
  cutFor(seconds: number): void {
    const a = ctx;
    if (!a || !musicBus || role === 'phone') return;
    const now = a.currentTime;
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), now);
    musicBus.gain.linearRampToValueAtTime(0.0001, now + 0.12);
    musicBus.gain.setValueAtTime(0.0001, now + seconds);
    musicBus.gain.linearRampToValueAtTime(musicVolume, now + seconds + 1.1);
  },
};

/** How long each cue ducks the music, in seconds. */
const DUCKING: Partial<Record<SfxName, number>> = {
  reveal: 0.6,
  roundWin: 0.7,
  caught: 0.7,
  gotAway: 0.6,
  fanfare: 1.6,
  cue: 0.5,
};

// Browsers suspend audio until the user interacts. One listener, then gone.
if (typeof window !== 'undefined') {
  const unlock = (): void => {
    audio.unlock();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}
