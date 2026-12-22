import { afterEach, describe, expect, it } from 'vitest';

import {
  beginPaletteDrag,
  endPaletteDrag,
  paletteDragType,
  resetPaletteDrag,
  subscribePaletteDrag,
} from './paletteDragBus';

/**
 * The palette/canvas channel is a module singleton, so the order of these tests
 * matters less than the reset: a drag left in flight would make the next test
 * believe a palette drag is active and quietly skip the cases that need one.
 */
afterEach(() => {
  resetPaletteDrag();
});

describe('paletteDragBus', () => {
  it('starts with no drag in flight', () => {
    expect(paletteDragType()).toBeNull();
  });

  it('publishes the dragged widget type synchronously', () => {
    beginPaletteDrag('product-grid');
    // Read IMMEDIATELY, with no await: a palette drag is synchronous with the
    // browser's `dragstart`, and the canvas's first `dragover` can arrive in the
    // same task. An async bus would report `null` for the first event of a drag.
    expect(paletteDragType()).toBe('product-grid');
  });

  it('notifies subscribers so the canvas can re-render the droppable size', () => {
    const seen: Array<string | null> = [];
    subscribePaletteDrag((type) => seen.push(type));

    beginPaletteDrag('text-block');
    endPaletteDrag();

    expect(seen).toEqual(['text-block', null]);
  });

  it('notifies every subscriber, not just the first', () => {
    const a: Array<string | null> = [];
    const b: Array<string | null> = [];
    subscribePaletteDrag((type) => a.push(type));
    subscribePaletteDrag((type) => b.push(type));

    beginPaletteDrag('header-bar');

    // Two panels can legitimately care — the canvas for the ghost, the palette for
    // its own "currently dragging" affordance. A bus that only called the first
    // listener would leave the second one stale for the whole drag.
    expect(a).toEqual(['header-bar']);
    expect(b).toEqual(['header-bar']);
  });

  it('ends on dragend whether the drop succeeded, failed or was cancelled', () => {
    beginPaletteDrag('spacer');
    endPaletteDrag();
    expect(paletteDragType()).toBeNull();
  });

  it('ignores a dragend with no drag in flight', () => {
    // `dragend` fires even when `dragstart` never did — a drag that started outside
    // the palette, or a cancelled gesture. It must not clobber a real drag.
    beginPaletteDrag('header-bar');
    expect(() => endPaletteDrag()).not.toThrow();
    endPaletteDrag();
    expect(paletteDragType()).toBeNull();
  });

  it('stops notifying an unsubscribed listener', () => {
    const seen: Array<string | null> = [];
    const unsubscribe = subscribePaletteDrag((type) => seen.push(type));

    beginPaletteDrag('nav-bar');
    unsubscribe();
    beginPaletteDrag('spacer');

    expect(seen).toEqual(['nav-bar']);
  });

  it('survives a listener unsubscribing from inside its own callback', () => {
    // React unmounts on a re-render, so the bus must not be iterating a Set that a
    // notification is mutating.
    const seen: Array<string | null> = [];
    const unsubscribe = subscribePaletteDrag((type) => {
      seen.push(type);
      unsubscribe();
    });
    const other = subscribePaletteDrag(() => undefined);

    expect(() => beginPaletteDrag('header-bar')).not.toThrow();
    expect(seen).toEqual(['header-bar']);

    unsubscribe();
    other();
  });

  it('lets a drag start again after an end', () => {
    // Two consecutive drags is the normal case, not an edge case.
    beginPaletteDrag('header-bar');
    endPaletteDrag();
    beginPaletteDrag('product-grid');
    expect(paletteDragType()).toBe('product-grid');
  });
});