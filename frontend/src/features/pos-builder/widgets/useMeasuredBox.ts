import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Measures an element's own content-box WIDTH and HEIGHT.
 *
 * `useMeasuredWidth` exists for the one widget (`product-grid`) that needs a
 * resolved column count. `recent-transactions` needs a second number from the same
 * element: how many fixed-height rows fit without clipping one, which is a question
 * CSS cannot answer (see `recentTransactionsLayout.ts`). Rather than attach two
 * observers to one node with two refs, this hook reads both axes in a single pass.
 *
 * The same `offsetWidth` / `offsetHeight` rule as `useMeasuredWidth` applies: the
 * builder zooms by scaling an ancestor, and `getBoundingClientRect` reports the
 * VISUAL size, so the layout size (`offset*`, or `ResizeObserver`'s `contentRect`)
 * is what must be fed back — otherwise a 50% zoom would halve the reported box.
 *
 * jsdom implements no `ResizeObserver`, so the fallback path (`measured` stays false
 * and the caller keeps its declared values) is a real, supported state, not only a
 * test artefact: an unmeasured widget shows its designed content rather than an
 * empty box.
 */

export interface MeasuredBoxOptions {
  readonly fallbackWidth?: number;
  readonly fallbackHeight?: number;
}

export interface MeasuredBox<T extends HTMLElement> {
  readonly ref: RefObject<T>;
  readonly width: number;
  readonly height: number;
  /** False until at least one real measurement has landed. */
  readonly measured: boolean;
}

export function useMeasuredBox<T extends HTMLElement>(
  options: MeasuredBoxOptions = {},
): MeasuredBox<T> {
  const fallbackWidth = options.fallbackWidth ?? 0;
  const fallbackHeight = options.fallbackHeight ?? 0;
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: fallbackWidth, height: fallbackHeight });
  const [measured, setMeasured] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const apply = (width: number, height: number): void => {
      const nextWidth = Number.isFinite(width) && width >= 0 ? width : 0;
      const nextHeight = Number.isFinite(height) && height >= 0 ? height : 0;
      setSize((current) =>
        current.width === nextWidth && current.height === nextHeight
          ? current
          : { width: nextWidth, height: nextHeight },
      );
      if (nextWidth > 0 || nextHeight > 0) {
        setMeasured(true);
      }
    };

    // Read once up front, so an already-laid-out element does not wait for the
    // first observer callback before it can fit its rows.
    const initialW = element.offsetWidth;
    const initialH = element.offsetHeight;
    if (initialW > 0 || initialH > 0) {
      apply(initialW, initialH);
    }

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const box = entry.contentBoxSize?.[0];
        const width = entry.contentRect?.width ?? box?.inlineSize ?? 0;
        const height = entry.contentRect?.height ?? box?.blockSize ?? 0;
        apply(width, height);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setSize({ width: fallbackWidth, height: fallbackHeight });
    setMeasured(false);
  }, [fallbackWidth, fallbackHeight]);

  return {
    ref,
    width: measured ? size.width : fallbackWidth,
    height: measured ? size.height : fallbackHeight,
    measured,
  };
}
