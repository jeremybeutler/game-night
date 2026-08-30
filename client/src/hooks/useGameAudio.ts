import { useEffect, useRef } from 'react';
import { EVENTS, type GameFrame, type HostView, type PhoneView, type PlayerJoinedPayload } from '@gn/shared';
import { getSocket } from '../lib/socket';
import { audio, type Intensity, type MusicTrack } from '../lib/audio';

/**
 * Turns game frames into music and sound.
 *
 * All the mapping lives here rather than being sprinkled through the screens,
 * so "what does this phase sound like" is one table you can read top to bottom.
 */

const TRACK_FOR: Record<string, MusicTrack> = {
  vibelash: 'vibelash',
  vibinit: 'vibinit',
  trivia: 'trivia',
};

/**
 * How hard the music pushes in each phase.
 *
 * Waiting states stay relaxed on purpose — the lobby, the beat between rounds,
 * and Vibin' It's reading window, where people are concentrating on a prompt
 * and a busy groove would just be noise. Anything with a clock on it runs at
 * Action, and the last ten seconds of those go to Crunch.
 */
const INTENSITY_FOR: Record<string, Intensity> = {
  // Vibelash
  write: 2,
  vote: 2,
  reveal: 1,
  // Vibin' It
  intro: 1, // the read window: deliberately calm
  cue: 0, // the music is cut here anyway
  discuss: 2,
  titles: 1,
  // Friend trivia
  collect: 1,
  question: 2,
  // Shared
  interlude: 1,
  scoreboard: 1,
};

/** Cue fired the first time a screen appears. */
const ENTER_SFX: Partial<Record<HostView['kind'], Parameters<typeof audio.play>[0]>> = {
  'vibelash.reveal': 'roundWin',
  'vibelash.matchup': 'reveal',
  'vibinit.cue': 'cue',
  'vibinit.reveal': 'reveal',
  'vibinit.titles': 'fanfare',
  'trivia.reveal': 'reveal',
  scoreboard: 'fanfare',
};

/** The host screen: music, room cues, and the last-ten-seconds push. */
export function useHostAudio(frame: GameFrame<HostView> | null, inLobby: boolean): void {
  const lastKind = useRef<string | null>(null);
  const tickedAt = useRef<number>(0);

  useEffect(() => {
    audio.setRole('host');
  }, []);

  // Track selection follows the game; the lobby has its own bed.
  useEffect(() => {
    if (inLobby) {
      audio.setMusic('lobby');
      audio.setIntensity(0);
      return;
    }
    if (!frame) return;
    audio.setMusic(TRACK_FOR[frame.gameId] ?? 'lobby');
  }, [frame?.gameId, inLobby]);

  // Screen-change cues.
  useEffect(() => {
    if (!frame) {
      lastKind.current = null;
      return;
    }
    const kind = frame.view.kind;
    if (kind === lastKind.current) return;
    lastKind.current = kind;

    if (kind === 'vibinit.cue') {
      // The starting gun owns the room: kill the bed, then bring it back for
      // the discussion.
      audio.cutFor(4.5);
    }

    if (kind === 'vibinit.reveal') {
      const view = frame.view as Extract<HostView, { kind: 'vibinit.reveal' }>;
      audio.play(view.caught ? 'caught' : 'gotAway');
      return;
    }

    const sfx = ENTER_SFX[kind];
    if (sfx) audio.play(sfx);
  }, [frame?.view.kind, frame?.phase]);

  /**
   * Intensity, re-evaluated on a slow interval because it depends on how much
   * of the phase timer is left, not just which phase it is.
   */
  useEffect(() => {
    if (inLobby || !frame) return;

    const evaluate = (): void => {
      const base = INTENSITY_FOR[frame.phase] ?? 1;
      let next: Intensity = base;

      const remaining = frame.timer ? frame.timer.endsAt - Date.now() : Infinity;
      // A deadline in sight pushes any action phase to the top.
      if (base >= 2 && remaining <= 10_000) next = 3;
      // Vibin' It voting is tense regardless of the clock.
      if (frame.phase === 'vote' && frame.gameId === 'vibinit') next = 3;

      audio.setIntensity(next);

      // Per-second ticks through the final three, matching the pulsing numeral.
      if (remaining <= 3_200 && remaining > 0) {
        const second = Math.ceil(remaining / 1000);
        if (tickedAt.current !== second) {
          tickedAt.current = second;
          audio.play('tick');
        }
      }
    };

    evaluate();
    const id = setInterval(evaluate, 250);
    return () => clearInterval(id);
  }, [frame?.phase, frame?.timer?.endsAt, frame?.gameId, inLobby]);
}

/** A blip as each new player takes a seat, so the host screen feels alive. */
export function useLobbyAudio(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const socket = getSocket();
    const onJoin = (payload: PlayerJoinedPayload): void => {
      // Nothing for reconnects — that is a recovery, not news.
      if (payload.reconnected) return;
      audio.play('join');
    };
    socket.on(EVENTS.ROOM_PLAYER_JOINED, onJoin);
    return () => {
      socket.off(EVENTS.ROOM_PLAYER_JOINED, onJoin);
    };
  }, [active]);
}

/** Phones: their own taps only. No music, no room cues. */
export function usePhoneAudio(frame: GameFrame<PhoneView> | null): void {
  const lastKind = useRef<string | null>(null);

  useEffect(() => {
    audio.setRole('phone');
  }, []);

  useEffect(() => {
    if (!frame) return;
    const kind = frame.view.kind;
    if (kind === lastKind.current) return;
    lastKind.current = kind;
    // A short blip when a new thing to do lands, so a pocketed phone gets
    // noticed. Nothing on passive screens.
    if (kind === 'vibelash.write' || kind === 'vibelash.vote' || kind === 'vibinit.vote' || kind === 'trivia.guess') {
      audio.play('tap');
    }
  }, [frame?.view.kind]);
}
