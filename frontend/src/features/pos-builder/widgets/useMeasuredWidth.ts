import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Measures an element's own content-box width.
 *
 * WHY AN OBSERVER AND NOT A CONTAINER QUERY. `WidgetFrame` already establishes a
 * container (`container-type: inline-size`), and the other 15 widgets degrade with
 * `@container` rules alone. `ProductGrid` is the exception because the builder
 * needs the RESOLVED COLUMN COUNT, not just a different set of styles: the column
 * count is part of what the designer configured (`props.columns`), so it has to be
 * clamped to what physically fits before it reaches the DOM. A container query
 * cannot feed a value back into JS, and duplicating the breakpoints in a
 * `minmax()` template would mean the JS and the CSS could disagree about the
 * column count. One observer, one number, one source of truth.
 *
 * jsdom implements neither container queries nor `ResizeObserver`, so tests drive
 * the measurement explicitly; the hook is written so the fallback path (`width`
 * stays 0 and the caller keeps its declared value) is a real, supported state and
 * not just a test artefact. Browsers in scope all ship `ResizeObserver`
 * (Chrome/Edge 105+, Safari 16+, Firefox 110+) and the generated POS is Electron,
 * i.e. Chromium.
 */

export interface MeasuredWidthOptions {
  /**
   * Width assumed before the first measurement, and whenever `ResizeObserver` is
   * unavailable. `0` means "not measured yet", which callers read as "keep the
   * declared value rather than guess".
   */
  readonly fallback?: number;
}

export interface MeasuredWidth<T extends HTMLElement> {
  readonly ref: React.RefObject<T>;
  /** Last observed width, or the fallback while unmeasured. */
  readonly width: number;
  /** False until at least one real measurement has landed. */
  readonly measured: boolean;
}

export function useMeasuredWidth<T extends HTMLElement>(
  options: MeasuredWidthOptions = {},
): MeasuredWidth<T> {
  const fallback = options.fallback ?? 0;
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);
  const [measured, setMeasured] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const apply = (next: number): void => {
      if (!Number.isFinite(next) || next < 0) return;
      setWidth((current) => (current === next ? current : next));
      setMeasured(true);
    };

    // Read once up front: an element can already be laid out, and waiting for the
    // first observer callback would flash the unreflowed column count.
    //
    // `offsetWidth`, NOT `getBoundingClientRect().width`: the builder zooms by
    // scaling an ancestor, and `getBoundingClientRect` reports the VISUAL size, so
    // a 50% zoom would report half the logical width and feed it back as the new
    // canvas width. `offsetWidth` is the layout size, which a transform cannot
    // change — as is `ResizeObserver`'s `contentRect` below.
    apply(element.offsetWidth);

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const boxWidth = entry.contentRect?.width;
        apply(typeof boxWidth === 'number' ? boxWidth : entry.contentBoxSize?.[0]?.inlineSize ?? 0);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Re-measure when the element remounts under a different width regime (a
  // breakpoint switch rebuilds the tree). Resetting to the fallback first keeps
  // the number honest instead of showing the previous breakpoint's width.
  useEffect(() => {
    setWidth(fallback);
    setMeasured(false);
  }, [fallback]);

  return { ref, width: measured ? width : fallback, measured };
}