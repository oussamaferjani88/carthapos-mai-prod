import { describe, expect, it } from 'vitest';

import { BREAKPOINTS } from '../contract/breakpoints';
import type { Placement, WidgetInstance } from '../contract/layoutDocument';

import {
  applyMinimumTarget,
  clampPlacement,
  columnsFor,
  enforceGuardrails,
  isWithinBounds,
  markSuspended,
  MIN_TARGET_ROWS,
  partitionByAvailability,
  placementsFor,
} from './guardrails';

const widget = (instanceId: string, extra: Partial<WidgetInstance> = {}): WidgetInstance => ({
  instanceId,
  // `kpi-tile` and `props` are both required by the schema, so a helper that
  // omits them would produce a document the schema rejects.
  type: 'kpi-tile',
  props: {},
  required: false,
  ...extra,
});

const place = (over: Partial<Placement> = {}): Placement => ({
  instanceId: 'w1',
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  ...over,
});

describe('columnsFor', () => {
  it('uses 12 / 8 / 4 columns for desktop / tablet / mobile', () => {
    expect(columnsFor('desktop')).toBe(12);
    expect(columnsFor('tablet')).toBe(8);
    expect(columnsFor('mobile')).toBe(4);
  });

  it('covers every declared breakpoint', () => {
    for (const breakpoint of BREAKPOINTS) {
      expect(columnsFor(breakpoint)).toBeGreaterThan(0);
    }
  });
});

describe('isWithinBounds', () => {
  it('accepts a placement exactly filling the grid', () => {
    expect(isWithinBounds(place({ x: 0, w: 12 }), 'desktop')).toBe(true);
  });

  it('accepts a placement flush against the right edge', () => {
    expect(isWithinBounds(place({ x: 8, w: 4 }), 'desktop')).toBe(true);
  });

  it('rejects one column past the right edge', () => {
    expect(isWithinBounds(place({ x: 9, w: 4 }), 'desktop')).toBe(false);
  });

  it('rejects a negative x', () => {
    expect(isWithinBounds(place({ x: -1 }), 'desktop')).toBe(false);
  });

  it('rejects a zero width', () => {
    expect(isWithinBounds(place({ w: 0 }), 'desktop')).toBe(false);
  });

  it('uses the breakpoint column count, not a fixed 12', () => {
    // 6 columns fits the 12-column desktop grid but overflows the 8-column
    // tablet grid, so the same placement is legal on one and not the other.
    expect(isWithinBounds(place({ x: 0, w: 6 }), 'tablet')).toBe(true);
    expect(isWithinBounds(place({ x: 4, w: 6 }), 'tablet')).toBe(false);
    expect(isWithinBounds(place({ x: 4, w: 6 }), 'desktop')).toBe(true);
  });
});

describe('clampPlacement', () => {
  it('leaves a legal placement untouched', () => {
    const input = place({ x: 2, y: 5, w: 4, h: 3 });
    expect(clampPlacement(input, 'desktop')).toEqual(input);
  });

  it('pulls an overhanging x back to the right edge', () => {
    expect(clampPlacement(place({ x: 11, w: 4 }), 'desktop')).toMatchObject({ x: 8, w: 4 });
  });

  it('pulls a negative x to zero', () => {
    expect(clampPlacement(place({ x: -3 }), 'desktop')).toMatchObject({ x: 0 });
  });

  it('pulls a negative y to zero', () => {
    expect(clampPlacement(place({ y: -4 }), 'desktop')).toMatchObject({ y: 0 });
  });

  it('narrowed a widget wider than the grid', () => {
    expect(clampPlacement(place({ x: 0, w: 20 }), 'desktop')).toMatchObject({ w: 12, x: 0 });
  });

  it('respects the breakpoint column count when narrowing', () => {
    expect(clampPlacement(place({ x: 0, w: 20 }), 'mobile')).toMatchObject({ w: 4, x: 0 });
  });

  it('never shrinks below the widget minW', () => {
    expect(clampPlacement(place({ w: 1, minW: 6 }), 'desktop')).toMatchObject({ w: 6 });
  });

  it('never grows above the widget maxW', () => {
    expect(clampPlacement(place({ w: 11, maxW: 4 }), 'desktop')).toMatchObject({ w: 4 });
  });

  it('never shrinks below the widget minH', () => {
    expect(clampPlacement(place({ h: 1, minH: 5 }), 'desktop')).toMatchObject({ h: 5 });
  });

  it('never grows above the widget maxH', () => {
    expect(clampPlacement(place({ h: 9, maxH: 3 }), 'desktop')).toMatchObject({ h: 3 });
  });

  it('keeps minW satisfiable even when maxW is smaller', () => {
    const result = clampPlacement(place({ w: 2, minW: 4, maxW: 3 }), 'desktop');
    expect(result.w).toBeGreaterThanOrEqual(4);
  });

  it('always returns a placement that fits', () => {
    for (const breakpoint of BREAKPOINTS) {
      const result = clampPlacement(place({ x: 99, y: -9, w: 30, h: 2 }), breakpoint);
      expect(isWithinBounds(result, breakpoint)).toBe(true);
    }
  });
});

describe('enforceGuardrails', () => {
  const context = { breakpoint: 'desktop' as const, instances: [widget('w1'), widget('w2')] };

  it('accepts legal placements and returns the ok discriminant', () => {
    const result = enforceGuardrails([place({ instanceId: 'w1' }), place({ instanceId: 'w2', x: 6 })], context);
    expect(result.status).toBe('ok');
  });

  it('clamps an overhanging drag instead of rejecting it', () => {
    const result = enforceGuardrails([place({ x: 10, w: 6 })], context);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(isWithinBounds(result.placements[0]!, 'desktop')).toBe(true);
  });

  it('reports a zero-size placement', () => {
    const result = enforceGuardrails([place({ w: 0 })], context);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems[0]!.code).toBe('zero-size');
  });

  it('reports a placement below minW', () => {
    const result = enforceGuardrails([place({ w: 2, minW: 4 })], context);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems[0]!.code).toBe('below-min-size');
  });

  it('reports a placement below minH', () => {
    const result = enforceGuardrails([place({ h: 1, minH: 3 })], context);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems[0]!.code).toBe('below-min-size');
  });

  it('reports a placement above maxW', () => {
    const result = enforceGuardrails([place({ w: 8, maxW: 4 })], context);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems[0]!.code).toBe('above-max-size');
  });

  it('reports a placement above maxH', () => {
    const result = enforceGuardrails([place({ h: 8, maxH: 3 })], context);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems[0]!.code).toBe('above-max-size');
  });

  it('reports a placement for a widget that is not on the page', () => {
    const result = enforceGuardrails([place({ instanceId: 'ghost' })], context);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems[0]!.code).toBe('not-on-breakpoint');
  });

  it('refuses the whole commit rather than accepting a partial one', () => {
    const result = enforceGuardrails(
      [place({ instanceId: 'w1' }), place({ instanceId: 'w2', w: 0 })],
      context,
    );
    expect(result.status).toBe('error');
  });

  it('includes a human-readable message per problem', () => {
    const result = enforceGuardrails([place({ instanceId: 'ghost' })], context);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems[0]!.message).toMatch(/w1|ghost/);
    expect(result.problems[0]!.message.length).toBeGreaterThan(0);
  });

  it('collects every problem, not just the first', () => {
    const result = enforceGuardrails(
      [place({ instanceId: 'ghost' }), place({ instanceId: 'w2', w: 0 })],
      context,
    );
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems.length).toBeGreaterThanOrEqual(2);
  });
});

describe('applyMinimumTarget', () => {
  it('leaves a target already at the touch-target floor alone', () => {
    const input = place({ h: MIN_TARGET_ROWS });
    expect(applyMinimumTarget(input)).toBe(input);
  });

  it('grows a shorter target to the floor', () => {
    expect(MIN_TARGET_ROWS).toBe(2);
    expect(applyMinimumTarget(place({ h: 1 })).h).toBe(2);
  });

  it('leaves a taller target alone', () => {
    expect(applyMinimumTarget(place({ h: 8 })).h).toBe(8);
  });
});

describe('partitionByAvailability', () => {
  it('splits available from unavailable instances', () => {
    const instances = [widget('a'), widget('b'), widget('c')];
    const result = partitionByAvailability(instances, (instance) => instance.instanceId !== 'b');
    expect(result.visible.map((i) => i.instanceId)).toEqual(['a', 'c']);
    expect(result.suspended.map((i) => i.instanceId)).toEqual(['b']);
  });

  it('puts everything in suspended when nothing is licensed', () => {
    const result = partitionByAvailability([widget('a')], () => false);
    expect(result.visible).toEqual([]);
    expect(result.suspended).toHaveLength(1);
  });

  it('keeps an instance with no required module available', () => {
    const result = partitionByAvailability([widget('a')], () => true);
    expect(result.visible).toHaveLength(1);
  });
});

describe('markSuspended', () => {
  it('flags exactly the listed instances', () => {
    const result = markSuspended([widget('a'), widget('b')], new Set(['b']));
    expect(result[0]!.suspended).toBeUndefined();
    expect(result[1]!.suspended).toBe(true);
  });

  it('leaves the array untouched (no mutation)', () => {
    const instances = [widget('a')];
    markSuspended(instances, new Set(['a']));
    expect(instances[0]!.suspended).toBeUndefined();
  });

  it('preserves every other instance field', () => {
    const result = markSuspended([widget('a', { required: true, type: 'nav-bar' })], new Set(['a']));
    expect(result[0]).toMatchObject({ instanceId: 'a', required: true, type: 'nav-bar' });
  });
});

describe('placementsFor', () => {
  it('reads the requested breakpoint', () => {
    const page = {
      pageId: 'p1',
      name: 'Home',
      placements: { desktop: [place()], tablet: [], mobile: [] },
      instances: [],
    };
    expect(placementsFor(page, 'desktop')).toHaveLength(1);
    expect(placementsFor(page, 'tablet')).toEqual([]);
  });

  it('returns an empty list for a breakpoint with no layout yet', () => {
    const page = { pageId: 'p1', name: 'Home', placements: { desktop: [], tablet: [], mobile: [] }, instances: [] };
    expect(placementsFor(page, 'mobile')).toEqual([]);
  });
});
