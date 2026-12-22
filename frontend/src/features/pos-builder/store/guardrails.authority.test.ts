import { describe, expect, it } from 'vitest';

import { CANONICAL_PAGE_IDS } from '../registry/moduleIds';
import type { Placement, WidgetInstance } from '../contract/layoutDocument';
import { validDocument } from '../test/fixtures';

import type { BuilderAction } from './actions';
import {
  boxesOverlap,
  checkAllowedPages,
  dedupeSingletons,
  enforceGuardrails,
  findOverlaps,
  resolveOverlaps,
} from './guardrails';
import { builderReducer, createInitialState, currentDocument, type BuilderState } from './reducer';

/**
 * REDUCER AUTHORITY (correction 2).
 *
 * The canvas proposes a layout when a drag or resize ends. It never decides the
 * final geometry: these tests feed it deliberately illegal proposals straight
 * into the reducer and assert the store either corrects or rejects them. If any
 * of these pass because of library behaviour instead of reducer behaviour, the
 * reducer has lost authority and persisted state can diverge from what the user
 * sees.
 */

const PAGE_ID = validDocument().pages[0]!.pageId;

const widget = (over: Partial<WidgetInstance> & { instanceId: string }): WidgetInstance => ({
  type: 'kpi-tile',
  props: {},
  required: false,
  ...over,
});

const place = (over: Partial<Placement> = {}): Placement => ({
  instanceId: 'w1',
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  ...over,
});

function stateWith(
  instances: WidgetInstance[],
  pageExtra: Record<string, unknown> = {},
): BuilderState {
  const base = validDocument();
  return createInitialState({
    document: {
      ...base,
      pages: [
        {
          ...base.pages[0]!,
          instances,
          placements: { desktop: [], tablet: [], mobile: [] },
          ...pageExtra,
        },
      ],
    },
  });
}

const commit = (
  state: BuilderState,
  pageId: string,
  placements: readonly Placement[],
  breakpoint: 'desktop' | 'tablet' | 'mobile' = 'desktop',
) => builderReducer(state, { type: 'layout/commit', pageId, breakpoint, placements });

const page = (state: BuilderState) => currentDocument(state).pages[0]!;
const boxes = (state: BuilderState, breakpoint: 'desktop' | 'tablet' | 'mobile' = 'desktop') =>
  page(state).placements[breakpoint];

describe('overlap detection', () => {
  it('detects a plain overlap', () => {
    expect(boxesOverlap(place({ x: 0, w: 4 }), place({ x: 2, w: 4 }))).toBe(true);
  });

  it('does not treat edge-touching boxes as overlapping', () => {
    expect(boxesOverlap(place({ x: 0, w: 4 }), place({ x: 4, w: 4 }))).toBe(false);
  });

  it('detects a vertical overlap', () => {
    expect(boxesOverlap(place({ y: 0, h: 3 }), place({ y: 2, h: 3 }))).toBe(true);
  });

  it('finds every overlapping pair', () => {
    const found = findOverlaps([
      place({ instanceId: 'a', x: 0, w: 4 }),
      place({ instanceId: 'b', x: 2, w: 4 }),
      place({ instanceId: 'c', x: 3, w: 4 }),
    ]);
    expect(found).toHaveLength(3);
  });

  it('reports nothing for a clean layout', () => {
    expect(findOverlaps([place({ instanceId: 'a', x: 0 }), place({ instanceId: 'b', x: 6 })])).toEqual([]);
  });
});

describe('resolveOverlaps', () => {
  it('pushes the second box below the first', () => {
    const resolved = resolveOverlaps(
      [place({ instanceId: 'a', x: 0, y: 0, h: 3 }), place({ instanceId: 'b', x: 0, y: 0, h: 3 })],
      12,
    );
    expect(findOverlaps(resolved)).toEqual([]);
    expect(resolved.find((p) => p.instanceId === 'b')!.y).toBeGreaterThanOrEqual(3);
  });

  it('keeps the first box where it was', () => {
    const resolved = resolveOverlaps(
      [place({ instanceId: 'a', x: 0, y: 0, h: 3 }), place({ instanceId: 'b', x: 0, y: 0, h: 3 })],
      12,
    );
    expect(resolved.find((p) => p.instanceId === 'a')).toMatchObject({ x: 0, y: 0 });
  });

  it('leaves a non-overlapping layout untouched', () => {
    const input = [place({ instanceId: 'a', x: 0 }), place({ instanceId: 'b', x: 6 })];
    expect(resolveOverlaps(input, 12)).toEqual(input);
  });

  it('never moves a locked box, even when a movable one overlaps it', () => {
    const resolved = resolveOverlaps(
      [
        place({ instanceId: 'nav', x: 0, y: 5, w: 4, h: 3, locked: true }),
        place({ instanceId: 'card', x: 0, y: 5, w: 4, h: 3 }),
      ],
      12,
    );
    expect(resolved.find((p) => p.instanceId === 'nav')).toMatchObject({ x: 0, y: 5 });
    expect(findOverlaps(resolved)).toEqual([]);
  });

  it('resolves a three-way pile-up', () => {
    const resolved = resolveOverlaps(
      [
        place({ instanceId: 'a', x: 0, y: 0, w: 4, h: 3 }),
        place({ instanceId: 'b', x: 0, y: 0, w: 4, h: 3 }),
        place({ instanceId: 'c', x: 0, y: 0, w: 4, h: 3 }),
      ],
      12,
    );
    expect(findOverlaps(resolved)).toEqual([]);
  });

  it('preserves input ordering', () => {
    const input = [
      place({ instanceId: 'a', x: 0 }),
      place({ instanceId: 'b', x: 2 }),
      place({ instanceId: 'c', x: 1 }),
    ];
    expect(resolveOverlaps(input, 12).map((p) => p.instanceId)).toEqual(['a', 'b', 'c']);
  });

  it('terminates on a dense stack instead of looping forever', () => {
    const resolved = resolveOverlaps(
      Array.from({ length: 12 }, (_, i) => place({ instanceId: `w${i}`, x: 0, y: 0, w: 4, h: 3 })),
      12,
    );
    expect(findOverlaps(resolved)).toEqual([]);
  });
});

describe('enforceGuardrails: overlap is adjusted by the reducer', () => {
  const context = {
    breakpoint: 'desktop' as const,
    instances: [widget({ instanceId: 'a' }), widget({ instanceId: 'b' })],
  };

  it('reports ok after correcting an overlapping proposal', () => {
    const result = enforceGuardrails(
      [place({ instanceId: 'a', x: 0, y: 0 }), place({ instanceId: 'b', x: 2, y: 0 })],
      context,
    );
    expect(result.status).toBe('ok');
  });

  it('returns non-overlapping placements', () => {
    const result = enforceGuardrails(
      [place({ instanceId: 'a', x: 0, y: 0 }), place({ instanceId: 'b', x: 2, y: 0 })],
      context,
    );
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(findOverlaps(result.placements)).toEqual([]);
  });
});

describe('enforceGuardrails: below minSize is rejected', () => {
  const context = {
    breakpoint: 'desktop' as const,
    instances: [widget({ instanceId: 'a' })],
  };

  it('rejects a width below minW', () => {
    const result = enforceGuardrails([place({ instanceId: 'a', w: 2, minW: 6 })], context);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.problems[0]!.code).toBe('below-min-size');
  });

  it('rejects a height below minH', () => {
    const result = enforceGuardrails([place({ instanceId: 'a', h: 1, minH: 4 })], context);
    expect(result.status).toBe('error');
  });

  it('accepts a placement exactly at the minimum', () => {
    const result = enforceGuardrails([place({ instanceId: 'a', w: 6, h: 4, minW: 6, minH: 4 })], context);
    expect(result.status).toBe('ok');
  });
});

describe('enforceGuardrails: out-of-grid is clamped', () => {
  const context = {
    breakpoint: 'desktop' as const,
    instances: [widget({ instanceId: 'a' })],
  };

  it('accepts and clamps an overhanging proposal rather than rejecting it', () => {
    const result = enforceGuardrails([place({ instanceId: 'a', x: 11, w: 4 })], context);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.placements[0]!.x + result.placements[0]!.w).toBeLessThanOrEqual(12);
  });

  it('clamps per breakpoint, not against a fixed 12 columns', () => {
    const mobile = { breakpoint: 'mobile' as const, instances: context.instances };
    const result = enforceGuardrails([place({ instanceId: 'a', x: 3, w: 4 })], mobile);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.placements[0]!.x + result.placements[0]!.w).toBeLessThanOrEqual(4);
  });

  it('narrows a box wider than the whole grid', () => {
    const result = enforceGuardrails([place({ instanceId: 'a', x: 0, w: 40 })], context);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.placements[0]!.w).toBe(12);
  });
});

describe('allowedPages', () => {
  it('accepts a target inside allowedPages', () => {
    expect(
      checkAllowedPages({ breakpoint: 'desktop', instances: [], requiresModule: 'sales', allowedPages: ['sales'] }),
    ).toEqual([]);
  });

  it('rejects a target outside allowedPages', () => {
    const problems = checkAllowedPages({
      breakpoint: 'desktop',
      instances: [],
      requiresModule: 'tables',
      allowedPages: ['sales', 'customers'],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]!.code).toBe('not-allowed-on-page');
  });

  it('allows everything when allowedPages is absent', () => {
    expect(checkAllowedPages({ breakpoint: 'desktop', instances: [], requiresModule: 'tables' })).toEqual([]);
  });

  it('allows everything when allowedPages is empty', () => {
    expect(
      checkAllowedPages({ breakpoint: 'desktop', instances: [], requiresModule: 'tables', allowedPages: [] }),
    ).toEqual([]);
  });

  it('names both values in the message', () => {
    const [problem] = checkAllowedPages({
      breakpoint: 'desktop',
      instances: [],
      requiresModule: 'tables',
      allowedPages: ['sales'],
    });
    expect(problem!.message).toMatch(/tables/);
    expect(problem!.message).toMatch(/sales/);
  });

  it('uses canonical page ids only', () => {
    expect(CANONICAL_PAGE_IDS).toContain('sales');
  });
});

describe('singleton', () => {
  it('keeps the first instance of a singleton type', () => {
    const { kept, duplicates } = dedupeSingletons([
      widget({ instanceId: 'nav1', type: 'nav-bar', singleton: true }),
      widget({ instanceId: 'nav2', type: 'nav-bar', singleton: true }),
    ]);
    expect(kept.map((i) => i.instanceId)).toEqual(['nav1']);
    expect(duplicates).toEqual(['nav2']);
  });

  it('allows unlimited instances of a non-singleton type', () => {
    const { kept, duplicates } = dedupeSingletons([
      widget({ instanceId: 'a', type: 'kpi-tile' }),
      widget({ instanceId: 'b', type: 'kpi-tile' }),
    ]);
    expect(kept).toHaveLength(2);
    expect(duplicates).toEqual([]);
  });

  it('allows different singleton types side by side', () => {
    const { kept } = dedupeSingletons([
      widget({ instanceId: 'nav', type: 'nav-bar', singleton: true }),
      widget({ instanceId: 'head', type: 'header-bar', singleton: true }),
    ]);
    expect(kept).toHaveLength(2);
  });
});

describe('reducer authority: every violation is corrected or rejected', () => {
  it('corrects an overlapping proposal instead of persisting the overlap', () => {
    const state = stateWith([widget({ instanceId: 'a' }), widget({ instanceId: 'b' })]);
    const next = commit(state, PAGE_ID, [
      place({ instanceId: 'a', x: 0, y: 0, w: 4, h: 3 }),
      place({ instanceId: 'b', x: 2, y: 0, w: 4, h: 3 }),
    ]);
    expect(findOverlaps(boxes(next))).toEqual([]);
    expect(next.lastProblems).toEqual([]);
  });

  it('rejects a proposal violating minSize and leaves prior state intact', () => {
    const seed = stateWith([widget({ instanceId: 'a' })]);
    const good = commit(seed, PAGE_ID, [place({ instanceId: 'a', x: 0, w: 4, h: 3 })]);
    expect(boxes(good)).toHaveLength(1);

    const bad = commit(good, PAGE_ID, [place({ instanceId: 'a', w: 2, minW: 8, h: 3 })]);
    expect(bad.lastProblems[0]!.message).toMatch(/narrower/);
    // The previously accepted placement survives the refused commit.
    expect(boxes(bad)[0]!.w).toBe(4);
  });

  it('clamps an out-of-grid proposal and persists the clamped value', () => {
    const state = stateWith([widget({ instanceId: 'a' })]);
    const next = commit(state, PAGE_ID, [place({ instanceId: 'a', x: 11, w: 4 })]);
    const box = boxes(next)[0]!;
    expect(box.x + box.w).toBeLessThanOrEqual(12);
  });

  it('refuses to add a second singleton of the same type', () => {
    const state = stateWith([widget({ instanceId: 'nav', type: 'nav-bar', singleton: true })]);
    const action: BuilderAction = {
      type: 'widget/add',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      instance: widget({ instanceId: 'nav2', type: 'nav-bar', singleton: true }),
    };
    const next = builderReducer(state, action);
    expect(page(next).instances).toHaveLength(1);
    expect(next.lastProblems[0]!.code).toBe('duplicate-singleton');
    expect(next.lastProblems[0]!.message).toMatch(/singleton/);
  });

  it('allows a second instance of a non-singleton type', () => {
    const state = stateWith([widget({ instanceId: 'a' })]);
    const next = builderReducer(state, {
      type: 'widget/add',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      instance: widget({ instanceId: 'b' }),
    });
    expect(page(next).instances).toHaveLength(2);
  });

  it('refuses to commit onto a page whose target is outside allowedPages', () => {
    const state = stateWith([widget({ instanceId: 'a' })], {
      requiresModule: 'tables',
      allowedPages: ['sales'],
    });
    const next = commit(state, PAGE_ID, [place({ instanceId: 'a' })]);
    expect(next.lastProblems[0]!.message).toMatch(/allowedPages/);
    expect(boxes(next)).toEqual([]);
  });

  it('allows the commit once the page rule is satisfied', () => {
    const state = stateWith([widget({ instanceId: 'a' })], {
      requiresModule: 'sales',
      allowedPages: ['sales', 'customers'],
    });
    expect(commit(state, PAGE_ID, [place({ instanceId: 'a' })]).lastProblems).toEqual([]);
  });

  it('never mutates a locked shell widget to resolve an overlap', () => {
    const state = stateWith([widget({ instanceId: 'nav' }), widget({ instanceId: 'card' })]);
    const next = commit(state, PAGE_ID, [
      place({ instanceId: 'nav', x: 0, y: 4, w: 12, h: 3, locked: true }),
      place({ instanceId: 'card', x: 0, y: 4, w: 4, h: 3 }),
    ]);
    expect(findOverlaps(boxes(next))).toEqual([]);
    expect(boxes(next).find((p) => p.instanceId === 'nav')).toMatchObject({ x: 0, y: 4, w: 12 });
  });

  it('is idempotent: committing an already-valid layout changes nothing', () => {
    const state = stateWith([widget({ instanceId: 'a' }), widget({ instanceId: 'b' })]);
    const layout = [place({ instanceId: 'a', x: 0 }), place({ instanceId: 'b', x: 6 })];
    const once = commit(state, PAGE_ID, layout);
    const twice = commit(once, PAGE_ID, layout);
    expect(boxes(twice)).toEqual(boxes(once));
  });
});
