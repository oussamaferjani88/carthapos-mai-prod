import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import '@/i18n/config';

import { PANEL_DRAWER_BREAKPOINT_PX, useIsWideViewport } from './useIsWideViewport';
import { PosBuilderShell } from './PosBuilder';
import { BuilderProvider } from '../../store/BuilderProvider';
import { createEmptyDocument } from '../../test/fixtures';

function renderShell() {
  return render(
    <MemoryRouter>
      <BuilderProvider document={createEmptyDocument()}>
        <PosBuilderShell onSave={() => {}} />
      </BuilderProvider>
    </MemoryRouter>,
  );
}

/** Minimal MediaQueryList stub; jsdom has no layout engine. */
function stubMatchMedia(matches: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql = {
    matches,
    media: `(min-width: ${PANEL_DRAWER_BREAKPOINT_PX}px)`,
    addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) =>
      listeners.add(cb),
    removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) =>
      listeners.delete(cb),
    addListener: (cb: (event: MediaQueryListEvent) => void) => listeners.add(cb),
    removeListener: (cb: (event: MediaQueryListEvent) => void) => listeners.delete(cb),
    dispatchEvent: () => true,
    onchange: null,
  };
  window.matchMedia = vi.fn().mockReturnValue(mql) as unknown as typeof window.matchMedia;
  return {
    set(next: boolean) {
      mql.matches = next;
      for (const cb of listeners) {
        cb({ matches: next } as MediaQueryListEvent);
      }
    },
  };
}

function Probe() {
  const isWide = useIsWideViewport();
  return <div data-testid="probe">{isWide ? 'wide' : 'narrow'}</div>;
}

describe('useIsWideViewport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('uses a 1280px breakpoint', () => {
    expect(PANEL_DRAWER_BREAKPOINT_PX).toBe(1280);
  });

  it('reports wide when the viewport is at least the breakpoint', () => {
    stubMatchMedia(true);
    render(<Probe />);
    expect(screen.getByTestId('probe').textContent).toBe('wide');
  });

  it('reports narrow below the breakpoint', () => {
    stubMatchMedia(false);
    render(<Probe />);
    expect(screen.getByTestId('probe').textContent).toBe('narrow');
  });

  it('reacts to a live change, not just first paint', () => {
    const media = stubMatchMedia(false);
    render(<Probe />);
    expect(screen.getByTestId('probe').textContent).toBe('narrow');

    act(() => media.set(true));
    expect(screen.getByTestId('probe').textContent).toBe('wide');

    act(() => media.set(false));
    expect(screen.getByTestId('probe').textContent).toBe('narrow');
  });

  it('renders the shell without crashing at either breakpoint', () => {
    stubMatchMedia(true);
    const wide = renderShell();
    expect(wide.container.querySelector('header')).not.toBeNull();
    cleanup();

    stubMatchMedia(false);
    const narrow = renderShell();
    expect(narrow.container.querySelector('header')).not.toBeNull();
  });
});