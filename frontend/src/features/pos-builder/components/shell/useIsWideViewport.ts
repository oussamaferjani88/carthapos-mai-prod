import { useEffect, useState } from 'react';

export const PANEL_DRAWER_BREAKPOINT_PX = 1280;

/** Below this width the inspector floats over the canvas instead of taking layout width. */
export const INSPECTOR_OVERLAY_BREAKPOINT_PX = 1440;

/** Side panels sit beside the canvas from 1280px; below that they are drawers. */
export function useIsWideViewport(): boolean {
  return useMinWidth(PANEL_DRAWER_BREAKPOINT_PX);
}

/** True when the builder (or, before it is measured, the window) is at least `px` wide. */
export function useMinWidth(px: number): boolean {
  const [isWide, setIsWide] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    try {
      return window.matchMedia(`(min-width: ${px}px)`).matches;
    } catch {
      return window.innerWidth >= px;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const el = document.querySelector('[data-testid="builder-root"], [data-testid="builder-root-wrapper"]');
    if (el && typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(() => {
        const w = el.getBoundingClientRect().width;
        setIsWide(w >= px);
      });
      obs.observe(el);
      const w = el.getBoundingClientRect().width;
      setIsWide(w >= px);
      return () => obs.disconnect();
    }
    if (typeof window.matchMedia === 'function') {
      const query = window.matchMedia(`(min-width: ${px}px)`);
      const apply = (event: MediaQueryListEvent | MediaQueryList) => setIsWide(event.matches);
      apply(query);
      if (typeof query.addEventListener === 'function') {
        const listener = (e: MediaQueryListEvent) => apply(e);
        query.addEventListener('change', listener);
        return () => query.removeEventListener('change', listener);
      }
      const legacy = (e: MediaQueryListEvent) => apply(e);
      query.addListener(legacy);
      return () => query.removeListener(legacy);
    }
  }, [px]);

  return isWide;
}
