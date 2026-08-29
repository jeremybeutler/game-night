import { useEffect, useState } from 'react';
import { pingHealth } from '../lib/socket';

export type WakeState = 'connecting' | 'waking' | 'awake' | 'unreachable';

/** Don't cry wolf: a healthy connect lands well inside this. */
const HINT_AFTER_MS = 2_500;
const POLL_EVERY_MS = 3_000;
/** Free-tier cold starts are 30-60s; past this something is actually wrong. */
const GIVE_UP_AFTER_MS = 90_000;

/**
 * Distinguishes "the server is asleep and booting" from "the server is broken".
 *
 * On a free tier the instance sleeps after ~15 minutes idle, and the first
 * visitor eats a 30-60 second cold start. Without this the host screen just
 * sits there looking dead, and the natural reaction is to reload — which
 * accomplishes nothing. So we ping /health in the background and tell the user
 * what is actually happening.
 */
export function useServerWake(connected: boolean): WakeState {
  const [state, setState] = useState<WakeState>(connected ? 'awake' : 'connecting');

  useEffect(() => {
    if (connected) {
      setState('awake');
      return;
    }

    setState('connecting');
    const startedAt = Date.now();
    const controller = new AbortController();
    let cancelled = false;

    const hintTimer = setTimeout(() => {
      if (!cancelled) setState('waking');
    }, HINT_AFTER_MS);

    // Keep knocking. Any request wakes a sleeping instance; /health is the
    // cheapest one and never touches room state.
    const poll = setInterval(() => {
      if (cancelled) return;
      if (Date.now() - startedAt > GIVE_UP_AFTER_MS) {
        setState('unreachable');
        clearInterval(poll);
        return;
      }
      void pingHealth(controller.signal);
    }, POLL_EVERY_MS);

    return () => {
      cancelled = true;
      clearTimeout(hintTimer);
      clearInterval(poll);
      controller.abort();
    };
  }, [connected]);

  return state;
}
