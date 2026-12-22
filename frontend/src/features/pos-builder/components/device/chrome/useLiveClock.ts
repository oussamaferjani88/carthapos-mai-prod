/**
 * A clock that ticks once a second WHILE ACTIVE and holds still otherwise.
 *
 * The POS footer's clock is a live one, but the editor must stay deterministic:
 * in edit mode it renders the time once and never re-renders for it. The store
 * stays pure — nothing here is dispatched — because time is not document state.
 *
 * The source is injectable so a test can pin it with fake timers instead of
 * waiting on the wall clock.
 */

import { useEffect, useState } from 'react';

export interface LiveClockOptions {
  /** When false the clock is read once and does not tick. */
  readonly active: boolean;
  readonly intervalMs?: number;
  /** Time source; overridable in tests. Must be referentially stable. */
  readonly now?: () => Date;
}

function systemNow(): Date {
  return new Date();
}

export function useLiveClock({ active, intervalMs = 1000, now = systemNow }: LiveClockOptions): Date {
  const [time, setTime] = useState<Date>(() => now());

  useEffect(() => {
    if (!active) return undefined;
    // Read immediately so leaving and re-entering preview never shows a stale
    // minute, then tick on the interval.
    setTime(now());
    const id = setInterval(() => setTime(now()), intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs, now]);

  return time;
}
