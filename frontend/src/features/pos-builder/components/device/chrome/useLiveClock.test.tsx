import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { useLiveClock } from './useLiveClock';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** A clock source the test can move by hand. */
function movableClock(startIso: string) {
  let current = new Date(startIso);
  return {
    now: () => new Date(current),
    advance: (ms: number) => {
      current = new Date(current.getTime() + ms);
    },
  };
}

describe('useLiveClock', () => {
  it('reads the time once on mount', () => {
    const clock = movableClock('2026-01-01T10:00:00');
    const { result } = renderHook(() => useLiveClock({ active: true, now: clock.now }));
    expect(result.current.toISOString()).toBe(new Date('2026-01-01T10:00:00').toISOString());
  });

  it('ticks once per interval while active', () => {
    const clock = movableClock('2026-01-01T10:00:00');
    const { result } = renderHook(() =>
      useLiveClock({ active: true, intervalMs: 1000, now: clock.now }),
    );

    act(() => {
      clock.advance(1000);
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.toISOString()).toBe(new Date('2026-01-01T10:00:01').toISOString());

    act(() => {
      clock.advance(1000);
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.toISOString()).toBe(new Date('2026-01-01T10:00:02').toISOString());
  });

  it('holds still when inactive', () => {
    const clock = movableClock('2026-01-01T10:00:00');
    const { result } = renderHook(() => useLiveClock({ active: false, now: clock.now }));

    act(() => {
      clock.advance(5000);
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.toISOString()).toBe(new Date('2026-01-01T10:00:00').toISOString());
  });

  it('stops ticking after unmount', () => {
    const clock = movableClock('2026-01-01T10:00:00');
    const { unmount } = renderHook(() => useLiveClock({ active: true, now: clock.now }));
    unmount();

    // Nothing throws and no "state update on unmounted component" warning fires.
    act(() => {
      clock.advance(2000);
      vi.advanceTimersByTime(2000);
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});
